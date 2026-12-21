from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import runtime
from ..config import APP_NAME
from ..db import get_db
from ..models import Attendance, Location, Period, SchoolClass, Student, User, Visit
from ..security import current_user, ensure_can_see, require, teacher_class_ids
from .common import audit, loc_label, media_url

router = APIRouter(prefix="/api", tags=["attendance"])
OK = ("present", "late", "excused")


def _check_class(db: Session, user: User, class_id: int):
    if user.role == "admin":
        return
    ids = teacher_class_ids(db, user)
    if class_id not in (ids or set()):
        raise HTTPException(403, "Not your class")


@router.get("/attendance/roster")
def roster(class_id: int, day: str | None = None, user: User = Depends(require("admin", "teacher")),
           db: Session = Depends(get_db)):
    _check_class(db, user, class_id)
    d = date.fromisoformat(day) if day else date.today()
    periods = db.scalars(select(Period).where(Period.class_id == class_id, Period.weekday == d.weekday())
                         .order_by(Period.start)).all()
    students = db.scalars(select(Student).where(Student.class_id == class_id, Student.active.is_(True))
                          .order_by(Student.name)).all()
    ids = [s.id for s in students] or [-1]
    rows = db.scalars(select(Attendance).where(Attendance.day == d, Attendance.student_id.in_(ids))).all()
    by = {(a.student_id, a.period_id): a for a in rows}
    locs = {l.id: l for l in db.scalars(select(Location))}
    now_cut = datetime.now() - timedelta(minutes=10)
    live = {v.student_id: v for v in db.scalars(select(Visit).where(Visit.student_id.in_(ids), Visit.last_seen >= now_cut))}
    out_students = []
    for s in students:
        cells = {}
        for p in periods:
            a = by.get((s.id, p.id))
            cells[p.id] = {"status": a.status, "first_seen": a.first_seen.strftime("%H:%M") if a.first_seen else None,
                           "source": a.source, "note": a.note} if a else None
        day_row = by.get((s.id, None))
        v = live.get(s.id)
        out_students.append({"id": s.id, "name": s.name, "reg_no": s.reg_no, "photo": media_url(s.photo_path),
                             "day_status": day_row.status if day_row else None,
                             "first_seen": day_row.first_seen.strftime("%H:%M") if day_row and day_row.first_seen else None,
                             "now": loc_label(locs.get(v.location_id)) if v else None, "cells": cells})
    now = datetime.now()
    return {"day": d.isoformat(), "class_id": class_id,
            "periods": [{"id": p.id, "subject": p.subject, "start": p.start.strftime("%H:%M"), "end": p.end.strftime("%H:%M"),
                         "location": loc_label(locs.get(p.location_id)),
                         "state": "done" if d < now.date() or (d == now.date() and p.end < now.time())
                         else "live" if d == now.date() and p.start <= now.time() <= p.end else "upcoming"}
                        for p in periods],
            "students": out_students}


class MarkIn(BaseModel):
    student_id: int
    day: str
    period_id: int | None = None
    status: str | None          # None = clear
    note: str | None = None


@router.put("/attendance/mark")
def mark(body: MarkIn, user: User = Depends(require("admin", "teacher")), db: Session = Depends(get_db)):
    st = db.get(Student, body.student_id)
    if not st:
        raise HTTPException(404, "Student not found")
    _check_class(db, user, st.class_id or -1)
    if body.status not in (None, "present", "late", "absent", "excused"):
        raise HTTPException(400, "Bad status")
    d = date.fromisoformat(body.day)
    pcond = (Attendance.period_id == body.period_id) if body.period_id else Attendance.period_id.is_(None)
    row = db.scalar(select(Attendance).where(Attendance.student_id == st.id, Attendance.day == d, pcond))
    prev = {"status": row.status, "source": row.source, "note": row.note} if row else None
    if body.status is None:
        if row:
            db.delete(row)
    else:
        if not row:
            row = Attendance(student_id=st.id, day=d, period_id=body.period_id, status=body.status)
            db.add(row)
        row.status, row.source, row.marked_by, row.note = body.status, "manual", user.id, body.note
    audit(db, user.id, "attendance.mark", f"{st.reg_no} {d} p{body.period_id} {prev and prev['status']}->{body.status}")
    db.commit()
    runtime.hub.publish({"type": "attendance", "student_id": st.id, "period_id": body.period_id, "status": body.status,
                         "day": body.day})
    return {"ok": True, "previous": prev}


class BulkIn(BaseModel):
    class_id: int
    day: str
    period_id: int | None = None
    status: str
    only_unmarked: bool = True


@router.post("/attendance/bulk")
def bulk(body: BulkIn, user: User = Depends(require("admin", "teacher")), db: Session = Depends(get_db)):
    _check_class(db, user, body.class_id)
    d = date.fromisoformat(body.day)
    n = 0
    for s in db.scalars(select(Student).where(Student.class_id == body.class_id, Student.active.is_(True))):
        pcond = (Attendance.period_id == body.period_id) if body.period_id else Attendance.period_id.is_(None)
        row = db.scalar(select(Attendance).where(Attendance.student_id == s.id, Attendance.day == d, pcond))
        if row and body.only_unmarked:
            continue
        if not row:
            row = Attendance(student_id=s.id, day=d, period_id=body.period_id, status=body.status)
            db.add(row)
        row.status, row.source, row.marked_by = body.status, "manual", user.id
        n += 1
    db.commit()
    return {"updated": n}


@router.get("/attendance/student/{sid}")
def student_attendance(sid: int, start: str | None = None, end: str | None = None,
                       user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    e = date.fromisoformat(end) if end else date.today()
    s_ = date.fromisoformat(start) if start else e - timedelta(days=89)
    rows = db.scalars(select(Attendance).where(Attendance.student_id == sid, Attendance.day.between(s_, e))).all()
    periods = {p.id: p for p in db.scalars(select(Period))}
    days: dict = {}
    subjects: dict = {}
    for a in rows:
        if a.period_id is None:
            days.setdefault(a.day.isoformat(), {"day": None, "p": 0, "a": 0})["day"] = a.status
            continue
        dd = days.setdefault(a.day.isoformat(), {"day": None, "p": 0, "a": 0})
        ok = a.status in OK
        dd["p" if ok else "a"] += 1
        p = periods.get(a.period_id)
        name = p.subject if p else "Other"
        sb = subjects.setdefault(name, {"subject": name, "attended": 0, "total": 0, "late": 0})
        sb["total"] += 1
        sb["attended"] += ok
        sb["late"] += a.status == "late"
    for sb in subjects.values():
        sb["pct"] = round(sb["attended"] * 100 / sb["total"], 1) if sb["total"] else None
    total = sum(sb["total"] for sb in subjects.values())
    att = sum(sb["attended"] for sb in subjects.values())
    late = sum(sb["late"] for sb in subjects.values())
    # streak of fully-present days
    streak = 0
    for k in sorted(days, reverse=True):
        if days[k]["a"] == 0 and days[k]["p"] > 0:
            streak += 1
        elif days[k]["p"] + days[k]["a"] > 0:
            break
    need = runtime.setting("low_attendance_pct", float)
    can_miss = int((att - need / 100 * total) / (need / 100)) if total and att * 100 / total >= need else 0
    to_recover = 0
    if total and att * 100 / total < need:
        to_recover = int(((need / 100) * total - att) / (1 - need / 100)) + 1
    return {"start": s_.isoformat(), "end": e.isoformat(), "days": days,
            "subjects": sorted(subjects.values(), key=lambda x: x["subject"]),
            "summary": {"total": total, "attended": att, "late": late,
                        "pct": round(att * 100 / total, 1) if total else None, "streak": streak,
                        "required_pct": need, "can_miss": max(0, can_miss), "classes_to_recover": to_recover}}


# ============================================================ reports
@router.get("/reports/attendance.csv")
def attendance_csv(class_id: int, start: str, end: str, user: User = Depends(require("admin", "teacher")),
                   db: Session = Depends(get_db)):
    _check_class(db, user, class_id)
    s_, e = date.fromisoformat(start), date.fromisoformat(end)
    cls = db.get(SchoolClass, class_id)
    students = db.scalars(select(Student).where(Student.class_id == class_id).order_by(Student.name)).all()
    periods = {p.id: p for p in db.scalars(select(Period).where(Period.class_id == class_id))}
    rows = db.scalars(select(Attendance).where(Attendance.student_id.in_([s.id for s in students] or [-1]),
                                               Attendance.day.between(s_, e), Attendance.period_id.is_not(None))
                      .order_by(Attendance.day)).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Date", "Register No", "Name", "Period", "Subject", "Status", "First seen", "Source", "Note"])
    names = {s.id: s for s in students}
    for a in rows:
        p = periods.get(a.period_id)
        s = names[a.student_id]
        w.writerow([a.day, s.reg_no, s.name, f"{p.start:%H:%M}-{p.end:%H:%M}" if p else "", p.subject if p else "",
                    a.status, a.first_seen.strftime("%H:%M") if a.first_seen else "", a.source, a.note or ""])
    w.writerow([])
    w.writerow(["Summary", "Register No", "Name", "Attended", "Total", "Percent"])
    for s in students:
        mine = [a for a in rows if a.student_id == s.id]
        ok = sum(a.status in OK for a in mine)
        w.writerow(["", s.reg_no, s.name, ok, len(mine), f"{ok * 100 / len(mine):.1f}" if mine else "-"])
    fn = f"attendance_{(cls.name if cls else class_id)}_{start}_{end}.csv".replace(" ", "_")
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{fn}"'})


@router.get("/reports/student/{sid}.pdf")
def student_pdf(sid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ensure_can_see(db, user, sid)
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    s = db.get(Student, sid)
    data = student_attendance(sid, None, None, user, db)
    visits = db.scalars(select(Visit).where(Visit.student_id == sid).order_by(Visit.first_seen.desc()).limit(25)).all()
    locs = {l.id: l for l in db.scalars(select(Location))}
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm)
    ss = getSampleStyleSheet()
    ink = colors.HexColor("#14161f")
    accent = colors.HexColor("#ff6a3d")
    el = [Paragraph(f"<font color='#ff6a3d'>{APP_NAME}</font> · Attendance report", ss["Title"]),
          Paragraph(f"<b>{s.name}</b> &nbsp; {s.reg_no} &nbsp; {s.school_class.name if s.school_class else ''}", ss["Normal"]),
          Paragraph(f"Period: {data['start']} to {data['end']} &nbsp; Generated {datetime.now():%d %b %Y %H:%M}", ss["Normal"]),
          Spacer(1, 6 * mm)]
    sm = data["summary"]
    kpi = Table([["Attendance", "Classes attended", "Late", "Present streak"],
                 [f"{sm['pct'] or 0}%", f"{sm['attended']} / {sm['total']}", str(sm["late"]), f"{sm['streak']} days"]],
                colWidths=[44 * mm] * 4)
    kpi.setStyle(TableStyle([("FONTSIZE", (0, 0), (-1, 0), 8), ("TEXTCOLOR", (0, 0), (-1, 0), colors.grey),
                             ("FONTSIZE", (0, 1), (-1, 1), 16), ("TEXTCOLOR", (0, 1), (0, 1), accent),
                             ("BOTTOMPADDING", (0, 1), (-1, 1), 8), ("BOX", (0, 0), (-1, -1), 0.5, colors.lightgrey)]))
    el += [kpi, Spacer(1, 6 * mm), Paragraph("Subject-wise", ss["Heading3"])]
    t = Table([["Subject", "Attended", "Total", "Late", "%"]] +
              [[x["subject"], x["attended"], x["total"], x["late"], f"{x['pct']}%"] for x in data["subjects"]],
              colWidths=[70 * mm, 25 * mm, 25 * mm, 25 * mm, 25 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), ink), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                           ("FONTSIZE", (0, 0), (-1, -1), 9), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f4f6")]),
                           ("GRID", (0, 0), (-1, -1), 0.25, colors.lightgrey)]))
    el += [t, Spacer(1, 6 * mm)]
    if s.consent and visits:
        el.append(Paragraph("Recent locations", ss["Heading3"]))
        vt = Table([["Date", "From", "To", "Location"]] +
                   [[v.first_seen.strftime("%d %b"), v.first_seen.strftime("%H:%M"), v.last_seen.strftime("%H:%M"),
                     loc_label(locs.get(v.location_id))] for v in visits], colWidths=[25 * mm, 22 * mm, 22 * mm, 101 * mm])
        vt.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), ink), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                                ("FONTSIZE", (0, 0), (-1, -1), 8.5), ("GRID", (0, 0), (-1, -1), 0.25, colors.lightgrey)]))
        el.append(vt)
    doc.build(el)
    return Response(buf.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{s.reg_no}_report.pdf"'})
