"""First-run data: an admin account plus (optionally) a sample school with 30 days of history,
so every dashboard has something to show before real students are enrolled.
Remove the sample data any time from Settings -> "Clear demo data".
"""
from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta

from sqlalchemy import func, select

from .db import session_scope
from .models import (Alert, Attendance, Camera, Location, ParentLink, Period, SchoolClass, Sighting, Student,
                     User, Visit)
from .security import hash_password

FIRST = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan", "Rohan",
         "Kabir", "Zaid", "Faizan", "Rahul", "Karthik", "Naveen", "Harsh", "Yash", "Dev", "Aisha", "Ananya", "Diya",
         "Saanvi", "Fatima", "Meera", "Priya", "Kavya", "Sneha", "Riya", "Zara", "Nisha", "Pooja", "Ira", "Myra",
         "Sara", "Divya", "Lakshmi", "Swathi", "Neha", "Tanvi", "Aditi", "Shreya", "Mehak", "Anika"]
LAST = ["Sharma", "Verma", "Khan", "Reddy", "Nair", "Iyer", "Patel", "Singh", "Gupta", "Rao", "Shaikh", "Menon",
        "Das", "Joshi", "Kulkarni", "Ansari", "Pillai", "Mehta", "Chowdhury", "Bose"]
SUBJECTS = ["Machine Learning", "Data Structures", "Statistics", "DBMS", "Python Lab", "Linear Algebra",
            "Computer Networks", "Deep Learning", "Data Viz", "Soft Skills"]

LOCATIONS = [
    # name, floor, kind, capacity, x, y, w, h
    ("Main Gate", "Ground floor", "gate", 0, 40, 470, 170, 90),
    ("Reception", "Ground floor", "office", 10, 230, 470, 160, 90),
    ("Corridor G", "Ground floor", "corridor", 80, 40, 360, 920, 80),
    ("Library", "Ground floor", "library", 120, 40, 60, 300, 270),
    ("Canteen", "Ground floor", "canteen", 150, 370, 60, 330, 270),
    ("Server Room", "Ground floor", "restricted", 4, 730, 60, 230, 130),
    ("Sports Ground", "Ground floor", "ground", 300, 730, 210, 230, 120),
    ("Class 101", "1st floor", "classroom", 60, 40, 60, 280, 230),
    ("Class 102", "1st floor", "classroom", 60, 350, 60, 280, 230),
    ("Staff Room", "1st floor", "restricted", 20, 660, 60, 300, 230),
    ("Corridor 1", "1st floor", "corridor", 80, 40, 320, 920, 80),
    ("Seminar Hall", "1st floor", "classroom", 200, 40, 430, 590, 130),
    ("Class 201", "2nd floor", "classroom", 60, 40, 60, 280, 230),
    ("AI Lab", "2nd floor", "lab", 40, 350, 60, 280, 230),
    ("Computer Lab", "2nd floor", "lab", 60, 660, 60, 300, 230),
    ("Corridor 2", "2nd floor", "corridor", 80, 40, 320, 920, 80),
    ("Exam Cell", "2nd floor", "restricted", 10, 660, 430, 300, 130),
]


def ensure_admin():
    with session_scope() as db:
        if not db.scalar(select(func.count()).select_from(User).where(User.role == "admin")):
            db.add(User(email="admin@school.local", password_hash=hash_password("admin123"), name="Administrator",
                        role="admin"))


def seed_demo(days: int = 30, per_class: int = 15):
    rnd = random.Random(42)
    with session_scope() as db:
        if db.scalar(select(func.count()).select_from(Location)):
            return False
        locs = {}
        for name, floor, kind, cap, x, y, w, h in LOCATIONS:
            l = Location(name=name, floor=floor, building="Main block", kind=kind, capacity=cap, map_x=x, map_y=y, map_w=w, map_h=h)
            db.add(l)
            locs[name] = l
        db.flush()
        cams = {}
        for name, l in locs.items():
            if l.kind == "gate":
                for d in ("in", "out"):
                    c = Camera(name=f"Gate {d.upper()}", source=f"demo://gate-{d}", location_id=l.id, direction=d)
                    db.add(c); cams[f"{name}:{d}"] = c
            else:
                c = Camera(name=f"CAM {name}", source=f"demo://{name.lower().replace(' ', '-')}", location_id=l.id)
                db.add(c); cams[name] = c
        db.flush()

        teachers = []
        for i, (n, e) in enumerate([("Dr. Kavitha Rao", "teacher"), ("Prof. Imran Shaikh", "teacher2"),
                                    ("Ms. Ritu Mehta", "teacher3"), ("Mr. Arvind Pillai", "teacher4")]):
            u = User(email=f"{e}@demo.local", password_hash=hash_password("teacher123"), name=n, role="teacher",
                     phone=f"98450{i:05d}")
            db.add(u); teachers.append(u)
        db.flush()
        classes = []
        for i, (cname, room) in enumerate([("AI&DS 1-A", "Class 101"), ("AI&DS 1-B", "Class 102"), ("CSE 2-A", "Class 201")]):
            c = SchoolClass(name=cname, home_location_id=locs[room].id, teacher_id=teachers[i].id)
            db.add(c); classes.append((c, room))
        db.flush()

        # timetable: Mon-Sat, 6 periods
        slots = [(time(9, 0), time(9, 50)), (time(9, 50), time(10, 40)), (time(11, 0), time(11, 50)),
                 (time(11, 50), time(12, 40)), (time(13, 30), time(14, 20)), (time(14, 20), time(15, 10))]
        periods = []
        for ci, (c, room) in enumerate(classes):
            for wd in range(6):
                for si, (a, b) in enumerate(slots):
                    if wd == 5 and si >= 4:
                        continue
                    subj = SUBJECTS[(ci * 3 + wd * 2 + si) % len(SUBJECTS)]
                    where = "AI Lab" if "Lab" in subj and ci != 2 else "Computer Lab" if "Lab" in subj else \
                        "Seminar Hall" if subj == "Soft Skills" else room
                    p = Period(class_id=c.id, weekday=wd, start=a, end=b, subject=subj, location_id=locs[where].id,
                               teacher_id=teachers[(ci + si) % 4].id)
                    db.add(p); periods.append(p)
        db.flush()

        students = []
        used = set()
        for ci, (c, room) in enumerate(classes):
            for k in range(per_class):
                while True:
                    fn, ln = rnd.choice(FIRST), rnd.choice(LAST)
                    if (fn, ln) not in used:
                        used.add((fn, ln)); break
                dob = date(2007 - ci, rnd.randint(1, 12), rnd.randint(1, 28))
                gender = "Female" if FIRST.index(fn) >= 20 else "Male"
                s = Student(reg_no=f"DEMO{ci + 1}{k + 1:02d}", name=f"{fn} {ln}", dob=dob,
                            age=(date.today() - dob).days // 365, gender=gender, class_id=c.id,
                            department="B.Tech AI & DS" if ci < 2 else "B.Tech CSE",
                            blood_group=rnd.choice(["A+", "B+", "O+", "AB+", "O-", "B-"]),
                            phone=f"9{rnd.randint(100000000, 999999999)}", guardian_name=f"{rnd.choice(FIRST[:20])} {ln}",
                            guardian_phone=f"8{rnd.randint(100000000, 999999999)}", address="Bengaluru",
                            valid_till="31/05/2029", consent=rnd.random() > 0.04)
                db.add(s); students.append((s, ci, room))
        db.flush()

        s0 = students[0][0]
        db.add(User(email="student@demo.local", password_hash=hash_password("student123"), name=s0.name, role="student",
                    student_id=s0.id))
        par = User(email="parent@demo.local", password_hash=hash_password("parent123"), name=s0.guardian_name,
                   role="parent", phone=s0.guardian_phone)
        db.add(par); db.flush()
        db.add(ParentLink(parent_user_id=par.id, student_id=s0.id))
        db.add(ParentLink(parent_user_id=par.id, student_id=students[16][0].id, relation="Parent"))

        # ------------------------------------------------ history
        now = datetime.now()
        by_class_day: dict = {}
        for p in periods:
            by_class_day.setdefault((p.class_id, p.weekday), []).append(p)
        loc_by_id = {l.id: l for l in locs.values()}
        cam_for = {l.id: cams[n] for n, l in locs.items() if n in cams}
        gate = locs["Main Gate"]
        reliability = {s.id: rnd.choice([0.97, 0.95, 0.93, 0.9, 0.86, 0.7]) for s, _, _ in students}
        rows_v, rows_s, rows_a = [], [], []

        def visit(sid, loc, t1, t2, conf, cam=None):
            cam = cam or cam_for.get(loc.id)
            rows_v.append(Visit(student_id=sid, location_id=loc.id, camera_id=cam.id if cam else None, first_seen=t1,
                                last_seen=t2, sightings=max(1, int((t2 - t1).total_seconds() // 60 // 2)), best_conf=conf))
            rows_s.append(Sighting(student_id=sid, camera_id=cam.id, location_id=loc.id, ts=t1, confidence=conf,
                                   face_px=rnd.choice([18, 24, 31, 46, 64, 90]), frames=rnd.randint(3, 12)))

        for back in range(days, -1, -1):
            d = date.today() - timedelta(days=back)
            if d.weekday() == 6:
                continue
            for s, ci, room in students:
                c = classes[ci][0]
                todays = sorted(by_class_day.get((c.id, d.weekday()), []), key=lambda p: p.start)
                if not todays:
                    continue
                cutoff = now if back == 0 else datetime.combine(d, time(23, 59))
                if rnd.random() > reliability[s.id]:
                    for p in todays:
                        if datetime.combine(d, p.end) < cutoff:
                            rows_a.append(Attendance(student_id=s.id, day=d, period_id=p.id, status="absent", source="auto"))
                    continue
                arrive = datetime.combine(d, time(8, 30)) + timedelta(minutes=rnd.gauss(18, 12))
                if arrive > cutoff:
                    continue
                late_day = arrive.time() > time(9, 10)
                rows_a.append(Attendance(student_id=s.id, day=d, period_id=None, status="late" if late_day else "present",
                                         first_seen=arrive, source="auto"))
                if s.consent:
                    visit(s.id, gate, arrive, arrive + timedelta(minutes=1), round(rnd.uniform(0.8, 0.97), 2), cams["Main Gate:in"])
                    corr = locs["Corridor G"]
                    visit(s.id, corr, arrive + timedelta(minutes=2), arrive + timedelta(minutes=4), round(rnd.uniform(0.6, 0.9), 2))
                skip_p = rnd.random() < 0.08
                for pi, p in enumerate(todays):
                    st, en = datetime.combine(d, p.start), datetime.combine(d, p.end)
                    if st > cutoff:
                        break
                    if skip_p and pi == 3:
                        if en < cutoff:
                            rows_a.append(Attendance(student_id=s.id, day=d, period_id=p.id, status="absent", source="auto"))
                        if s.consent:
                            visit(s.id, locs["Canteen"], st + timedelta(minutes=5), min(en, cutoff), round(rnd.uniform(0.6, 0.9), 2))
                        continue
                    seen = max(arrive + timedelta(minutes=5), st - timedelta(minutes=rnd.randint(0, 6)) + timedelta(minutes=rnd.choice([0, 0, 0, 2, 14])))
                    status = "late" if seen > st + timedelta(minutes=10) else "present"
                    rows_a.append(Attendance(student_id=s.id, day=d, period_id=p.id, status=status, first_seen=seen, source="auto"))
                    if s.consent:
                        visit(s.id, loc_by_id[p.location_id], seen, min(en, cutoff), round(rnd.uniform(0.55, 0.97), 2))
                    if p.end == time(12, 40) and en + timedelta(minutes=5) < cutoff and s.consent:
                        spot = locs["Canteen"] if rnd.random() < 0.7 else locs["Library"]
                        visit(s.id, spot, en + timedelta(minutes=4), min(en + timedelta(minutes=45), cutoff), round(rnd.uniform(0.5, 0.9), 2))
                    if p.end == time(10, 40) and rnd.random() < 0.25 and en + timedelta(minutes=3) < cutoff and s.consent:
                        visit(s.id, locs["Library"], en + timedelta(minutes=2), en + timedelta(minutes=18), round(rnd.uniform(0.5, 0.9), 2))
                last_end = datetime.combine(d, todays[-1].end)
                if last_end + timedelta(minutes=5) < cutoff and s.consent:
                    out = last_end + timedelta(minutes=rnd.randint(3, 25))
                    visit(s.id, gate, out, out + timedelta(minutes=1), round(rnd.uniform(0.8, 0.97), 2), cams["Main Gate:out"])
        db.add_all(rows_v); db.add_all(rows_s); db.add_all(rows_a)

        # a few sample alerts
        t = now - timedelta(hours=2)
        sA, sB, sC = students[3][0], students[9][0], students[20][0]
        db.add_all([
            Alert(kind="unknown_face", severity="warn", title="Unknown person detected",
                  message="An unregistered face at Ground floor · Corridor G (CAM Corridor G).", location_id=locs["Corridor G"].id,
                  camera_id=cams["Corridor G"].id, audience="admin", ts=t),
            Alert(kind="restricted", severity="critical", title=f"{sA.name} entered a restricted area",
                  message="Seen at 1st floor · Staff Room (CAM Staff Room).", student_id=sA.id, location_id=locs["Staff Room"].id,
                  audience="admin,teacher", ts=t + timedelta(minutes=25)),
            Alert(kind="left_campus", severity="warn", title=f"{sB.name} left campus during class hours",
                  message="Seen exiting at Ground floor · Main Gate at 11:20.", student_id=sB.id, location_id=gate.id,
                  audience="admin,teacher,parent", ts=t + timedelta(minutes=50)),
            Alert(kind="low_attendance", severity="warn", title=f"{sC.name}'s attendance is 68%",
                  message="Below the 75% requirement over the last 30 days.", student_id=sC.id,
                  audience="teacher,parent,student", ts=t - timedelta(hours=20)),
            Alert(kind="absent", severity="warn", title=f"{s0.name} missed Statistics",
                  message="Not seen in class during 11:00-11:50.", student_id=s0.id, audience="teacher,parent,student",
                  ts=t - timedelta(days=1)),
        ])
    return True
