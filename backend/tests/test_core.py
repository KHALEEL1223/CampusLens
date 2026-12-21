"""Run from the backend folder:  python -m pytest -q"""
import os
import sys
import tempfile
from datetime import date, datetime, time
from pathlib import Path

import numpy as np

_tmp = tempfile.mkdtemp()
os.environ.update(DATA_DIR=_tmp, DATABASE_URL=f"sqlite:///{Path(_tmp, 't.db').as_posix()}", ENABLE_CAMERAS="0", SEED_DEMO="1")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.vision.idcard import age_from, parse_date, parse_fields  # noqa: E402
from app.vision.tracker import Decider, Track, Tracker  # noqa: E402


def _lines(*texts):
    return [{"text": t, "parts": t.split("  "), "h": 20, "score": 0.95} for t in texts]


def test_idcard_label_value_same_line():
    r = parse_fields(_lines("DEMO INSTITUTE", "Name : AISHA KHAN", "Reg. No : 21AD1001", "D.O.B : 14/03/2007",
                            "Blood Group : B-", "Mobile : 98765 43210", "Father's Name : Imran Khan"))["fields"]
    assert r["name"] == "Aisha Khan"
    assert r["reg_no"] == "21AD1001"
    assert r["dob"] == "2007-03-14"
    assert r["blood_group"] == "B-"
    assert r["phone"] == "9876543210"
    assert r["guardian_name"] == "Imran Khan"
    assert isinstance(r["age"], int)


def test_idcard_value_on_next_line_and_fallbacks():
    r = parse_fields(_lines("SCHOOL OF ENGINEERING", "NAME", "PRIYA NAIR", "Roll No 22CS045", "25.07.2007"))["fields"]
    assert r["name"] == "Priya Nair"
    assert r["reg_no"] == "22CS045"
    assert r["dob"] == "2007-07-25"


def test_dates_and_age():
    assert parse_date("DOB: 5 Jan 2006") == date(2006, 1, 5)
    assert age_from(date(2007, 3, 14), date(2026, 3, 13)) == 18
    assert age_from(date(2007, 3, 14), date(2026, 3, 14)) == 19


class F:
    def __init__(self, bbox, size, q=0.3):
        self.bbox = np.array(bbox, float)
        self.size = size
        self.quality = q
        self.embedding = np.ones(512, np.float32) / np.sqrt(512)


def test_far_face_needs_several_frames():
    d = Decider(0.40, 0.30)
    t = Track(bbox=np.array([0, 0, 18, 18], float))
    for i in range(4):
        t.add(F([0, 0, 18, 18], 18), {7: 0.36, 9: 0.12}, None)
        assert d.decide(t)[0] is None            # a single blurry look is never trusted
    t.add(F([0, 0, 18, 18], 18), {7: 0.36, 9: 0.12}, None)
    sid, conf, state = d.decide(t)
    assert sid == 7 and state == "match"


def test_close_face_matches_fast_and_ambiguous_does_not():
    d = Decider(0.40, 0.30)
    t = Track(bbox=np.array([0, 0, 90, 90], float))
    t.add(F([0, 0, 90, 90], 90, 0.9), {3: 0.62, 4: 0.2}, None)
    assert d.decide(t)[0] == 3
    amb = Track(bbox=np.array([0, 0, 90, 90], float))
    for _ in range(3):
        amb.add(F([0, 0, 90, 90], 90, 0.9), {3: 0.47, 4: 0.45}, None)
    assert d.decide(amb)[0] is None             # two lookalikes -> no guess


def test_tracker_keeps_identity_across_frames():
    tr = Tracker()
    a = tr.update([F([100, 100, 120, 120], 20)])[0][0]
    b = tr.update([F([104, 101, 124, 121], 20)])[0][0]
    assert a.id == b.id


def test_api_flow():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        tok = c.post("/api/auth/login", json={"login": "admin@school.local", "password": "admin123"}).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        assert c.get("/api/dashboard/admin", headers=h).status_code == 200
        students = c.get("/api/students", headers=h).json()
        assert len(students) == 45
        s = students[0]
        r = c.put("/api/attendance/mark", headers=h, json={"student_id": s["id"], "day": date.today().isoformat(), "period_id": None, "status": "excused"})
        assert r.status_code == 200
        # student can only see themself
        st = c.post("/api/auth/login", json={"login": "student@demo.local", "password": "student123"}).json()
        hs = {"Authorization": f"Bearer {st['token']}"}
        mine = st["user"]["student_id"]
        other = next(x["id"] for x in students if x["id"] != mine)
        assert c.get(f"/api/students/{mine}/timeline", headers=hs).status_code == 200
        assert c.get(f"/api/students/{other}/timeline", headers=hs).status_code == 403
        assert c.get("/api/cameras", headers=hs).status_code == 403


def test_period_attendance_from_sighting():
    from app import runtime
    from app.db import session_scope
    from app.models import Attendance, Period, Student
    from app.pipeline import mark_seen
    from app.db import Base, engine
    from app.seed import ensure_admin, seed_demo
    Base.metadata.create_all(engine)
    ensure_admin()
    with session_scope() as db:
        empty = db.query(Student).count() == 0
    if empty:
        seed_demo(days=1)
    runtime.load_settings()
    with session_scope() as db:
        s = db.query(Student).first()
        day = date.today()
        p = Period(class_id=s.class_id, weekday=day.weekday(), start=time(23, 0), end=time(23, 50), subject="Test", location_id=None)
        db.add(p)
        db.flush()
        ch = mark_seen(db, s, 1, datetime.combine(day, time(23, 15)))
        assert any(x["period_id"] == p.id and x["status"] == "late" for x in ch)
        db.flush()
        row = db.query(Attendance).filter_by(student_id=s.id, period_id=p.id).one()
        assert row.status == "late"
