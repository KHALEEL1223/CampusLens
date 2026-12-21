/**
 * In-browser fake backend for the Vercel demo (VITE_DEMO=1).
 * Mirrors the real FastAPI responses closely so every screen works without a server.
 * Data lives in memory and resets on reload. Live sightings are simulated every few seconds.
 */
type Any = any;

// ------------------------------------------------------------------ utils
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const dayIso = (d: Date) => iso(d).slice(0, 10);
const at = (day: Date, hm: string, addMin = 0) => { const [h, m] = hm.split(":").map(Number); const d = new Date(day); d.setHours(h, m + addMin, 0, 0); return d; };
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// Demo clock: Sundays borrow Monday's timetable so the demo never looks empty.
const weekday = (d: Date) => { const w = (d.getDay() + 6) % 7; return w === 6 ? 0 : w; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const OK = ["present", "late", "excused"];

// ------------------------------------------------------------------ static school
const FIRST = ["Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan", "Rohan", "Kabir", "Zaid", "Faizan", "Rahul", "Karthik", "Naveen", "Harsh", "Yash", "Dev",
  "Aisha", "Ananya", "Diya", "Saanvi", "Fatima", "Meera", "Priya", "Kavya", "Sneha", "Riya", "Zara", "Nisha", "Pooja", "Ira", "Myra", "Sara", "Divya", "Lakshmi", "Swathi", "Neha", "Tanvi", "Aditi", "Shreya", "Mehak", "Anika"];
const LAST = ["Sharma", "Verma", "Khan", "Reddy", "Nair", "Iyer", "Patel", "Singh", "Gupta", "Rao", "Shaikh", "Menon", "Das", "Joshi", "Kulkarni", "Ansari", "Pillai", "Mehta", "Chowdhury", "Bose"];
const SUBJECTS = ["Machine Learning", "Data Structures", "Statistics", "DBMS", "Python Lab", "Linear Algebra", "Computer Networks", "Deep Learning", "Data Viz", "Soft Skills"];
const LOCS: [string, string, string, number, number, number, number, number][] = [
  ["Main Gate", "Ground floor", "gate", 0, 40, 470, 170, 90], ["Reception", "Ground floor", "office", 10, 230, 470, 160, 90],
  ["Corridor G", "Ground floor", "corridor", 80, 40, 360, 920, 80], ["Library", "Ground floor", "library", 120, 40, 60, 300, 270],
  ["Canteen", "Ground floor", "canteen", 150, 370, 60, 330, 270], ["Server Room", "Ground floor", "restricted", 4, 730, 60, 230, 130],
  ["Sports Ground", "Ground floor", "ground", 300, 730, 210, 230, 120], ["Class 101", "1st floor", "classroom", 60, 40, 60, 280, 230],
  ["Class 102", "1st floor", "classroom", 60, 350, 60, 280, 230], ["Staff Room", "1st floor", "restricted", 20, 660, 60, 300, 230],
  ["Corridor 1", "1st floor", "corridor", 80, 40, 320, 920, 80], ["Seminar Hall", "1st floor", "classroom", 200, 40, 430, 590, 130],
  ["Class 201", "2nd floor", "classroom", 60, 40, 60, 280, 230], ["AI Lab", "2nd floor", "lab", 40, 350, 60, 280, 230],
  ["Computer Lab", "2nd floor", "lab", 60, 660, 60, 300, 230], ["Corridor 2", "2nd floor", "corridor", 80, 40, 320, 920, 80],
  ["Exam Cell", "2nd floor", "restricted", 10, 660, 430, 300, 130],
];

const db: Any = { locations: [], cameras: [], classes: [], users: [], students: [], periods: [], visits: [], attendance: [], alerts: [], reads: new Set<string>(), faces: [], audit: [], settings: {
  school_name: "Demo Institute of Technology", match_threshold: "0.40", small_face_threshold: "0.30", late_grace_min: "10", early_window_min: "10",
  retention_days: "90", self_learning: "1", antispoof: "1", campus_open: "08:00", campus_close: "17:00", low_attendance_pct: "75", unknown_alerts: "1" } };
let nextId = 10000;
const nid = () => ++nextId;
const label = (l: Any) => (l ? `${l.floor} · ${l.name}` : null);
const loc = (id: number) => db.locations.find((l: Any) => l.id === id);

function build() {
  LOCS.forEach(([name, floor, kind, capacity, x, y, w, h], i) => db.locations.push({ id: i + 1, name, floor, building: "Main block", kind, capacity, map: { x, y, w, h } }));
  let cid = 1;
  db.locations.forEach((l: Any) => {
    if (l.kind === "gate") ["in", "out"].forEach((d) => db.cameras.push({ id: cid++, name: `Gate ${d.toUpperCase()}`, source: `demo://gate-${d}`, location_id: l.id, direction: d, enabled: true, long_range: true, scan_interval: 1, min_face_px: 12 }));
    else db.cameras.push({ id: cid++, name: `CAM ${l.name}`, source: `demo://${l.name}`, location_id: l.id, direction: "none", enabled: true, long_range: true, scan_interval: 1, min_face_px: 12 });
  });
  db.users.push({ id: 1, name: "Administrator", email: "admin@school.local", role: "admin", password: "admin123", phone: null, student_id: null, active: true });
  [["Dr. Kavitha Rao", "teacher"], ["Prof. Imran Shaikh", "teacher2"], ["Ms. Ritu Mehta", "teacher3"], ["Mr. Arvind Pillai", "teacher4"]].forEach(([n, e], i) =>
    db.users.push({ id: 2 + i, name: n, email: `${e}@demo.local`, role: "teacher", password: "teacher123", phone: `98450000${i}`, active: true }));
  [["AI&DS 1-A", 8, 2], ["AI&DS 1-B", 9, 3], ["CSE 2-A", 13, 4]].forEach(([n, l, t], i) => db.classes.push({ id: i + 1, name: n, home_location_id: l, teacher_id: t }));
  const slots = [["09:00", "09:50"], ["09:50", "10:40"], ["11:00", "11:50"], ["11:50", "12:40"], ["13:30", "14:20"], ["14:20", "15:10"]];
  let pid = 1;
  db.classes.forEach((c: Any, ci: number) => {
    for (let wd = 0; wd < 6; wd++) slots.forEach(([s, e], si) => {
      if (wd === 5 && si >= 4) return;
      const subj = SUBJECTS[(ci * 3 + wd * 2 + si) % SUBJECTS.length];
      const where = subj.includes("Lab") ? (ci === 2 ? 15 : 14) : subj === "Soft Skills" ? 12 : c.home_location_id;
      db.periods.push({ id: pid++, class_id: c.id, weekday: wd, start: s, end: e, subject: subj, location_id: where, teacher_id: 2 + ((ci + si) % 4) });
    });
  });
  const used = new Set<string>();
  let sid = 1;
  db.classes.forEach((c: Any, ci: number) => {
    for (let k = 0; k < 15; k++) {
      let fn = "", ln = "";
      do { fn = pick(FIRST); ln = pick(LAST); } while (used.has(fn + ln));
      used.add(fn + ln);
      const dob = new Date(2007 - ci, Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 27));
      db.students.push({ id: sid, reg_no: `DEMO${ci + 1}${pad(k + 1)}`, name: `${fn} ${ln}`, dob: dayIso(dob), age: new Date().getFullYear() - dob.getFullYear() - 1,
        gender: FIRST.indexOf(fn) >= 20 ? "Female" : "Male", class_id: c.id, department: ci < 2 ? "B.Tech AI & DS" : "B.Tech CSE", blood_group: pick(["A+", "B+", "O+", "AB+", "O-", "B-"]),
        phone: `9${Math.floor(rnd() * 1e9)}`, guardian_name: `${pick(FIRST.slice(0, 20))} ${ln}`, guardian_phone: `8${Math.floor(rnd() * 1e9)}`, address: "Bengaluru", valid_till: "31/05/2029",
        photo: null, id_card: null, consent: rnd() > 0.04, active: true, rel: pick([0.97, 0.95, 0.93, 0.9, 0.86, 0.7]) });
      db.faces.push({ id: nid(), student_id: sid, source: "id_card", quality: 0.8, face_px: 118, created_at: iso(new Date(Date.now() - 40 * 864e5)) });
      if (rnd() > 0.4) db.faces.push({ id: nid(), student_id: sid, source: "camera", quality: 0.42, face_px: 38, created_at: iso(new Date(Date.now() - 5 * 864e5)) });
      sid++;
    }
  });
  const s0 = db.students[0];
  db.users.push({ id: 20, name: s0.name, email: "student@demo.local", role: "student", password: "student123", student_id: s0.id, active: true });
  db.users.push({ id: 21, name: s0.guardian_name, email: "parent@demo.local", role: "parent", password: "parent123", phone: s0.guardian_phone, children: [s0.id, db.students[16].id], active: true });

  // history
  const now = new Date();
  for (let back = 30; back >= 0; back--) {
    const d = new Date(); d.setDate(d.getDate() - back); d.setHours(0, 0, 0, 0);
    if (d.getDay() === 0 && back !== 0) continue;
    const inHours = now.getHours() >= 9 && now.getHours() < 17;
    const cutoff = back === 0 && inHours ? now : at(d, "23:59");
    db.students.forEach((s: Any) => {
      const todays = db.periods.filter((p: Any) => p.class_id === s.class_id && p.weekday === weekday(d)).sort((a: Any, b: Any) => a.start.localeCompare(b.start));
      if (!todays.length) return;
      if (rnd() > s.rel) { todays.forEach((p: Any) => at(d, p.end) < cutoff && db.attendance.push({ id: nid(), student_id: s.id, day: dayIso(d), period_id: p.id, status: "absent", source: "auto" })); return; }
      const arrive = at(d, "08:30", Math.round(18 + (rnd() - 0.5) * 30));
      if (arrive > cutoff) return;
      db.attendance.push({ id: nid(), student_id: s.id, day: dayIso(d), period_id: null, status: arrive > at(d, "09:10") ? "late" : "present", first_seen: iso(arrive), source: "auto" });
      const V = (lid: number, a: Date, b: Date, camDir?: string) => s.consent && db.visits.push({ id: nid(), student_id: s.id, location_id: lid, camera_id: db.cameras.find((c: Any) => c.location_id === lid && (!camDir || c.direction === camDir))?.id, first_seen: iso(a), last_seen: iso(b), sightings: Math.max(1, Math.round((+b - +a) / 120000)), best_conf: 0.55 + rnd() * 0.42 });
      V(1, arrive, new Date(+arrive + 60000), "in");
      V(3, new Date(+arrive + 120000), new Date(+arrive + 240000));
      const skip = rnd() < 0.08;
      todays.forEach((p: Any, pi: number) => {
        const st = at(d, p.start), en = at(d, p.end);
        if (st > cutoff) return;
        if (skip && pi === 3) { if (en < cutoff) db.attendance.push({ id: nid(), student_id: s.id, day: dayIso(d), period_id: p.id, status: "absent", source: "auto" }); V(5, new Date(+st + 300000), en < cutoff ? en : cutoff); return; }
        const seen = new Date(Math.max(+arrive + 300000, +st - rnd() * 360000 + (rnd() < 0.12 ? 840000 : 0)));
        db.attendance.push({ id: nid(), student_id: s.id, day: dayIso(d), period_id: p.id, status: +seen > +st + 600000 ? "late" : "present", first_seen: iso(seen), source: "auto" });
        V(p.location_id, seen, en < cutoff ? en : cutoff);
        if (p.end === "12:40" && +en + 300000 < +cutoff) V(rnd() < 0.7 ? 5 : 4, new Date(+en + 240000), new Date(Math.min(+en + 2700000, +cutoff)));
      });
      const lastEnd = at(d, todays[todays.length - 1].end);
      if (+lastEnd + 300000 < +cutoff) { const out = new Date(+lastEnd + (3 + rnd() * 20) * 60000); V(1, out, new Date(+out + 60000), "out"); }
    });
  }
  // people on campus right now (refreshed by the simulated feed)
  const spots = [8, 8, 8, 9, 9, 13, 14, 5, 5, 4, 3, 11, 12];
  const here = new Set(db.attendance.filter((a: Any) => a.day === dayIso(now) && a.period_id === null).map((a: Any) => a.student_id));
  db.students.filter((s: Any) => here.has(s.id)).sort(() => rnd() - 0.5).slice(0, 30).forEach((s: Any) => {
    if (!s.consent) return;
    const lid = pick(spots), first = new Date(Date.now() - (10 + rnd() * 40) * 60000);
    db.visits.push({ id: nid(), student_id: s.id, location_id: lid, camera_id: db.cameras.find((c: Any) => c.location_id === lid)?.id, first_seen: iso(first), last_seen: iso(new Date(Date.now() - rnd() * 240000)), sightings: 6, best_conf: 0.7 + rnd() * 0.25 });
  });
  const t = new Date(Date.now() - 2 * 3600e3);
  const A = (kind: string, severity: string, title: string, message: string, student_id: number | null, location_id: number | null, audience: string, ts: Date) =>
    db.alerts.push({ id: nid(), kind, severity, title, message, student_id, location_id, audience, ts: iso(ts), resolved: false, snapshot: null });
  const [sA, sB, sC] = [db.students[3], db.students[9], db.students[20]];
  A("unknown_face", "warn", "Unknown person detected", "An unregistered face at Ground floor · Corridor G (CAM Corridor G).", null, 3, "admin", t);
  A("restricted", "critical", `${sA.name} entered a restricted area`, "Seen at 1st floor · Staff Room (CAM Staff Room).", sA.id, 10, "admin,teacher", new Date(+t + 25 * 60000));
  A("left_campus", "warn", `${sB.name} left campus during class hours`, "Seen exiting at Ground floor · Main Gate at 11:20.", sB.id, 1, "admin,teacher,parent", new Date(+t + 50 * 60000));
  A("low_attendance", "warn", `${sC.name}'s attendance is 68%`, "Below the 75% requirement over the last 30 days.", sC.id, null, "teacher,parent,student", new Date(+t - 20 * 3600e3));
  A("absent", "warn", `${s0.name} missed Statistics`, "Not seen in class during 11:00-11:50.", s0.id, null, "teacher,parent,student", new Date(+t - 24 * 3600e3));
  A("spoof", "critical", "Possible photo / screen spoof", `Someone showed a picture of ${db.students[12].name} to CAM Class 101. Attendance was not marked.`, db.students[12].id, 8, "admin,teacher", new Date(+t - 3 * 3600e3));
}
build();

// ------------------------------------------------------------------ session & scoping
let me: Any = null;
try { const id = Number(localStorage.getItem("demo-user")); me = db.users.find((u: Any) => u.id === id) ?? null; } catch {}

function visible(): Set<number> | null {
  if (!me || me.role === "admin") return null;
  if (me.role === "student") return new Set([me.student_id]);
  if (me.role === "parent") return new Set(me.children);
  const cids = teacherClasses();
  return new Set(db.students.filter((s: Any) => cids.has(s.class_id)).map((s: Any) => s.id));
}
function teacherClasses(): Set<number> {
  if (!me || me.role === "admin") return new Set(db.classes.map((c: Any) => c.id));
  return new Set([...db.classes.filter((c: Any) => c.teacher_id === me.id).map((c: Any) => c.id), ...db.periods.filter((p: Any) => p.teacher_id === me.id).map((p: Any) => p.class_id)]);
}
const meOut = () => ({ id: me.id, name: me.name, email: me.email, role: me.role, phone: me.phone, student_id: me.student_id ?? null, app_name: "CampusLens",
  children: me.role === "parent" ? me.children.map((id: number) => { const s = db.students.find((x: Any) => x.id === id); return { id, name: s.name, reg_no: s.reg_no, photo: null, class_name: cls(s.class_id)?.name }; }) : [] });
const cls = (id: number) => db.classes.find((c: Any) => c.id === id);

// ------------------------------------------------------------------ serializers
const lastVisit = (sid: number) => { let v: Any = null; for (const x of db.visits) if (x.student_id === sid && (!v || x.last_seen > v.last_seen)) v = x; return v; };
const isLive = (ts: string) => Date.now() - new Date(ts).getTime() <= 10 * 60000;
function studentOut(s: Any) {
  const v = lastVisit(s.id), l = v && loc(v.location_id);
  const { rel, ...rest } = s;
  return { ...rest, class_name: cls(s.class_id)?.name ?? null, faces: db.faces.filter((f: Any) => f.student_id === s.id).length,
    last_seen: v ? { location_id: v.location_id, location: label(l), kind: l.kind, ts: v.last_seen, live: isLive(v.last_seen) } : null };
}
function visitOut(v: Any) {
  const l = loc(v.location_id);
  return { id: v.id, location_id: v.location_id, location: label(l), kind: l.kind, floor: l.floor, camera_id: v.camera_id, from: v.first_seen, to: v.last_seen,
    minutes: Math.max(1, Math.round((+new Date(v.last_seen) - +new Date(v.first_seen)) / 60000)), sightings: v.sightings, confidence: +v.best_conf.toFixed(2), snapshot: null };
}
function camOut(c: Any) {
  const l = loc(c.location_id);
  const here = db.visits.filter((v: Any) => v.location_id === c.location_id && isLive(v.last_seen)).slice(-3);
  return { ...c, source_raw: c.source, location: label(l), location_kind: l?.kind, status: { online: c.enabled, fps: 12.5, resolution: "1920x1080", faces: here.length, proc_ms: 420 + Math.round(rnd() * 300), error: "",
    known_now: here.map((v: Any) => ({ student_id: v.student_id, name: db.students.find((s: Any) => s.id === v.student_id)?.name ?? "", confidence: 0.86, face_px: 34 })) } };
}
function alertsFor(limit = 30, unresolved = false, kind?: string | null) {
  const vis = visible();
  return db.alerts.filter((a: Any) => (me.role === "admin" || (a.audience.includes(me.role) && a.student_id && vis!.has(a.student_id))) && (!unresolved || !a.resolved) && (!kind || a.kind === kind))
    .sort((a: Any, b: Any) => b.ts.localeCompare(a.ts)).slice(0, limit)
    .map((a: Any) => ({ ...a, student: db.students.find((s: Any) => s.id === a.student_id)?.name ?? null, location: label(loc(a.location_id)), read: db.reads.has(`${me.id}:${a.id}`) }));
}
function trend(ids: Set<number> | null, days = 14) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = dayIso(d);
    const rows = db.attendance.filter((a: Any) => a.day === k && a.period_id && (!ids || ids.has(a.student_id)));
    out.push({ day: k, pct: rows.length ? +(rows.filter((a: Any) => OK.includes(a.status)).length * 100 / rows.length).toFixed(1) : null, late: rows.filter((a: Any) => a.status === "late").length });
  }
  return out;
}
function liveVisits(ids: Set<number> | null) {
  const m = new Map<number, Any>();
  db.visits.forEach((v: Any) => { if (isLive(v.last_seen) && (!ids || ids.has(v.student_id))) { const p = m.get(v.student_id); if (!p || v.last_seen > p.last_seen) m.set(v.student_id, v); } });
  return m;
}
function feed(ids: Set<number> | null, n = 15) {
  return [...db.visits].filter((v: Any) => !ids || ids.has(v.student_id)).sort((a, b) => b.first_seen.localeCompare(a.first_seen)).slice(0, n).map((v: Any) => {
    const s = db.students.find((x: Any) => x.id === v.student_id);
    return { id: v.id, student_id: v.student_id, name: s.name, photo: null, location: label(loc(v.location_id)), ts: v.first_seen, confidence: +v.best_conf.toFixed(2), face_px: [18, 24, 31, 46, 64][v.id % 5], snapshot: null };
  });
}
function timeline(sid: number, day: string) {
  const s = db.students.find((x: Any) => x.id === sid);
  const visits = db.visits.filter((v: Any) => v.student_id === sid && v.first_seen.startsWith(day)).sort((a: Any, b: Any) => a.first_seen.localeCompare(b.first_seen)).map(visitOut);
  const wd = weekday(new Date(day + "T12:00:00"));
  const att = db.attendance.filter((a: Any) => a.student_id === sid && a.day === day);
  const periods = db.periods.filter((p: Any) => p.class_id === s.class_id && p.weekday === wd).sort((a: Any, b: Any) => a.start.localeCompare(b.start)).map((p: Any) => {
    const a = att.find((x: Any) => x.period_id === p.id);
    return { id: p.id, subject: p.subject, start: p.start, end: p.end, location: label(loc(p.location_id)), status: a?.status ?? null, first_seen: a?.first_seen ? a.first_seen.slice(11, 16) : null, source: a?.source ?? null };
  });
  return { day, visits, periods, day_status: att.find((a: Any) => a.period_id === null)?.status ?? null };
}
function studentAttendance(sid: number) {
  const rows = db.attendance.filter((a: Any) => a.student_id === sid);
  const days: Any = {}, subjects: Any = {};
  rows.forEach((a: Any) => {
    const dd = (days[a.day] ??= { day: null, p: 0, a: 0 });
    if (a.period_id === null) { dd.day = a.status; return; }
    const ok = OK.includes(a.status);
    ok ? dd.p++ : dd.a++;
    const name = db.periods.find((p: Any) => p.id === a.period_id)?.subject ?? "Other";
    const sb = (subjects[name] ??= { subject: name, attended: 0, total: 0, late: 0 });
    sb.total++; sb.attended += +ok; sb.late += +(a.status === "late");
  });
  Object.values(subjects).forEach((sb: Any) => (sb.pct = +(sb.attended * 100 / sb.total).toFixed(1)));
  const total = Object.values(subjects).reduce((s: number, x: Any) => s + x.total, 0) as number;
  const att = Object.values(subjects).reduce((s: number, x: Any) => s + x.attended, 0) as number;
  const late = Object.values(subjects).reduce((s: number, x: Any) => s + x.late, 0) as number;
  let streak = 0;
  for (const k of Object.keys(days).sort().reverse()) { if (days[k].a === 0 && days[k].p > 0) streak++; else if (days[k].p + days[k].a > 0) break; }
  const need = 75, pctv = total ? att * 100 / total : 0;
  return { start: "", end: "", days, subjects: Object.values(subjects).sort((a: Any, b: Any) => a.subject.localeCompare(b.subject)),
    summary: { total, attended: att, late, pct: total ? +pctv.toFixed(1) : null, streak, required_pct: need,
      can_miss: pctv >= need ? Math.floor((att - need / 100 * total) / (need / 100)) : 0, classes_to_recover: pctv < need ? Math.floor((need / 100 * total - att) / (1 - need / 100)) + 1 : 0 } };
}
function periodOut(p: Any) { return { ...p, location: label(loc(p.location_id)), teacher: db.users.find((u: Any) => u.id === p.teacher_id)?.name ?? null }; }
function classOut(c: Any) { return { ...c, home_location: label(loc(c.home_location_id)), teacher: db.users.find((u: Any) => u.id === c.teacher_id)?.name ?? null, students: db.students.filter((s: Any) => s.class_id === c.id && s.active).length }; }

function minimalPdf(lines: string[]) {
  const esc = (s: string) => s.replace(/[()\\]/g, (m) => "\\" + m).replace(/[^\x20-\x7e]/g, "-");
  const body = ["BT /F1 18 Tf 50 790 Td (" + esc(lines[0]) + ") Tj ET", ...lines.slice(1).map((l, i) => `BT /F1 11 Tf 50 ${760 - i * 16} Td (${esc(l)}) Tj ET`)].join("\n");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Blob([out], { type: "application/pdf" });
}

class HttpErr extends Error { constructor(public status: number, m: string) { super(m); } }

// ------------------------------------------------------------------ router
export async function mockFetch(method: string, url: string, body?: Any): Promise<Any> {
  await sleep(120 + Math.random() * 220);
  const u = new URL(url, "http://x");
  const p = u.pathname, q = u.searchParams;
  const m = (re: RegExp) => p.match(re);
  let r: RegExpMatchArray | null;

  if (p === "/api/auth/login") {
    const usr = db.users.find((x: Any) => (x.email === body.login.trim().toLowerCase() || x.phone === body.login.trim()) && x.password === body.password);
    if (!usr) throw new HttpErr(401, "Wrong login or password");
    me = usr; localStorage.setItem("demo-user", String(usr.id));
    return { token: "demo-" + usr.id, user: meOut() };
  }
  if (!me) throw new HttpErr(401, "Not signed in");
  if (p === "/api/auth/me") return meOut();
  if (p === "/api/auth/password") { if (body.old !== me.password) throw new HttpErr(400, "Current password is wrong"); me.password = body.new; return { ok: true }; }
  const vis = visible();
  const today = dayIso(new Date());

  // dashboards
  if (p === "/api/dashboard/admin") {
    const day = db.attendance.filter((a: Any) => a.day === today && a.period_id === null);
    const present = day.filter((a: Any) => OK.includes(a.status)).length;
    const live = liveVisits(null);
    const arrivals: Record<number, number> = {};
    day.forEach((a: Any) => a.first_seen && (arrivals[+a.first_seen.slice(11, 13)] = (arrivals[+a.first_seen.slice(11, 13)] || 0) + 1));
    const occ: Record<number, number> = {};
    live.forEach((v) => (occ[v.location_id] = (occ[v.location_id] || 0) + 1));
    return {
      kpis: { students: db.students.length, enrolled: new Set(db.faces.map((f: Any) => f.student_id)).size, present_today: present, late_today: day.filter((a: Any) => a.status === "late").length,
        pct_today: db.students.length ? +(present * 100 / db.students.length).toFixed(1) : null, on_campus: live.size, cameras_online: db.cameras.filter((c: Any) => c.enabled).length, cameras: db.cameras.length,
        alerts_open: db.alerts.filter((a: Any) => !a.resolved && a.ts.startsWith(today)).length },
      trend: trend(null), arrivals: Array.from({ length: 12 }, (_, i) => ({ hour: i + 7, count: arrivals[i + 7] || 0 })),
      classes: db.classes.map((c: Any) => { const ids = db.students.filter((s: Any) => s.class_id === c.id).map((s: Any) => s.id); const pr = day.filter((a: Any) => ids.includes(a.student_id) && OK.includes(a.status)).length; return { id: c.id, name: c.name, present: pr, total: ids.length, pct: +(pr * 100 / ids.length).toFixed(1) }; }),
      occupancy: Object.entries(occ).map(([lid, n]) => { const l = loc(+lid); return { location_id: +lid, location: label(l), kind: l.kind, count: n, capacity: l.capacity }; }).sort((a, b) => b.count - a.count),
      feed: feed(null), alerts: alertsFor(6, true),
    };
  }
  if (p === "/api/dashboard/teacher") {
    const cids = teacherClasses(), now = new Date(), wd = weekday(now), t = hm(now);
    const schedule = db.periods.filter((x: Any) => x.weekday === wd && (x.teacher_id === me.id || cids.has(x.class_id))).sort((a: Any, b: Any) => a.start.localeCompare(b.start)).map((x: Any) => {
      const ids = db.students.filter((s: Any) => s.class_id === x.class_id).map((s: Any) => s.id);
      const rows = db.attendance.filter((a: Any) => a.day === today && a.period_id === x.id);
      return { id: x.id, class_id: x.class_id, class_name: cls(x.class_id).name, subject: x.subject, start: x.start, end: x.end, location: label(loc(x.location_id)),
        state: x.end < t ? "done" : x.start <= t ? "live" : "upcoming", total: ids.length, present: rows.filter((a: Any) => OK.includes(a.status)).length, late: rows.filter((a: Any) => a.status === "late").length, absent: rows.filter((a: Any) => a.status === "absent").length };
    });
    const since = dayIso(new Date(Date.now() - 30 * 864e5));
    const agg: Record<number, [number, number]> = {};
    db.attendance.forEach((a: Any) => { if (a.period_id && a.day >= since && vis!.has(a.student_id)) { const g = (agg[a.student_id] ??= [0, 0]); g[1]++; g[0] += +OK.includes(a.status); } });
    const risk = Object.entries(agg).filter(([, [o, tt]]) => tt >= 5 && o * 100 / tt < 75).map(([id, [o, tt]]) => { const s = db.students.find((x: Any) => x.id === +id); return { id: +id, name: s.name, reg_no: s.reg_no, photo: null, pct: +(o * 100 / tt).toFixed(1) }; }).sort((a, b) => a.pct - b.pct);
    return { classes: db.classes.filter((c: Any) => cids.has(c.id)).map((c: Any) => ({ id: c.id, name: c.name })), schedule, trend: trend(vis), at_risk: risk.slice(0, 8), feed: feed(vis, 10), alerts: alertsFor(6, true), on_campus: liveVisits(vis).size, students: vis!.size };
  }
  if ((r = m(/^\/api\/dashboard\/student\/(\d+)$/))) {
    const sid = +r[1];
    const tl = timeline(sid, today);
    const now = hm(new Date());
    return { student: await mockFetch("GET", `/api/students/${sid}`), timeline: tl, attendance: studentAttendance(sid), next_period: tl.periods.find((x: Any) => x.end >= now) ?? null, alerts: alertsFor(20).filter((a: Any) => a.student_id === sid).slice(0, 6) };
  }
  if (p === "/api/live/map") {
    const live = liveVisits(vis);
    const staff = me.role === "admin" || me.role === "teacher";
    const locations = db.locations.map((l: Any) => {
      const people = [...live.values()].filter((v) => v.location_id === l.id).map((v) => { const s = db.students.find((x: Any) => x.id === v.student_id); return { id: s.id, name: s.name, photo: null, since: v.first_seen.slice(11, 16), last: v.last_seen }; });
      return { ...l, label: label(l), people, count: people.length, cameras: staff ? db.cameras.filter((c: Any) => c.location_id === l.id).map((c: Any) => ({ id: c.id, name: c.name, online: c.enabled })) : [] };
    });
    return { floors: ["Ground floor", "1st floor", "2nd floor"], locations, total: live.size, updated: iso(new Date()) };
  }

  // students
  if (p === "/api/students" && method === "GET") {
    const qq = (q.get("q") || "").toLowerCase(), cid = q.get("class_id");
    return db.students.filter((s: Any) => (!vis || vis.has(s.id)) && (!qq || s.name.toLowerCase().includes(qq) || s.reg_no.toLowerCase().includes(qq)) && (!cid || s.class_id === +cid)).sort((a: Any, b: Any) => a.name.localeCompare(b.name)).map(studentOut);
  }
  if (p === "/api/students/scan-id") {
    await sleep(1400);
    const n = pick(FIRST) + " " + pick(LAST);
    return { temp_id: "demo" + nid(), fields: { name: n, reg_no: `21AD${1000 + Math.floor(rnd() * 900)}`, dob: "2007-03-14", age: 19, department: "B.Tech AI & DS", blood_group: "B+", phone: "9876543210", guardian_name: "Imran " + n.split(" ")[1], valid_till: "31/05/2029" },
      confidence: {}, lines: ["DEMO INSTITUTE OF TECHNOLOGY", "STUDENT IDENTITY CARD", `Name : ${n.toUpperCase()}`, "Reg. No : 21AD1xxx", "Course : B.Tech AI & DS", "D.O.B : 14/03/2007", "Blood Group : B+"],
      face: null, duplicate: null, reg_exists: null };
  }
  if (p === "/api/students/bulk-id") return { results: [{ file: "card1.jpg", ok: false, message: "Bulk enrolment runs on the installed app (needs the OCR engine)." }] };
  if (p === "/api/students" && method === "POST") {
    if (db.students.some((s: Any) => s.reg_no === body.reg_no.toUpperCase())) throw new HttpErr(409, `Register number ${body.reg_no} already exists`);
    const s = { id: nid(), ...body, reg_no: body.reg_no.toUpperCase(), photo: null, id_card: null, active: true, rel: 0.95 };
    delete s.temp_id; delete s.photos; delete s.create_logins;
    db.students.push(s);
    (body.photos || []).forEach(() => db.faces.push({ id: nid(), student_id: s.id, source: "photo", quality: 0.8, face_px: 160, created_at: iso(new Date()) }));
    return { student: studentOut(s), faces: (body.photos || []).map((_: Any, i: number) => ({ source: `Photo ${i + 1}`, ok: true, message: "Added" })), logins: { student: { login: s.reg_no, password: s.reg_no }, ...(s.guardian_phone ? { parent: { login: s.guardian_phone, password: s.guardian_phone } } : {}) } };
  }
  if ((r = m(/^\/api\/students\/(\d+)$/))) {
    const s = db.students.find((x: Any) => x.id === +r![1]);
    if (!s) throw new HttpErr(404, "Student not found");
    if (method === "DELETE") { db.students = db.students.filter((x: Any) => x !== s); return { ok: true }; }
    if (method === "PUT") { Object.assign(s, body, { reg_no: body.reg_no.toUpperCase() }); delete s.photos; delete s.temp_id; return { student: studentOut(s), faces: [] }; }
    const since = dayIso(new Date(Date.now() - 30 * 864e5));
    const rows = db.attendance.filter((a: Any) => a.student_id === s.id && a.period_id && a.day >= since);
    const c = (k: string) => rows.filter((a: Any) => a.status === k).length;
    return { ...studentOut(s), face_samples: db.faces.filter((f: Any) => f.student_id === s.id), login: `${s.reg_no.toLowerCase()}@student.local`,
      parents: db.users.filter((u: Any) => u.role === "parent" && u.children?.includes(s.id)).map((u: Any) => ({ id: u.id, name: u.name, phone: u.phone, email: u.email })),
      attendance_30d: { total: rows.length, present: c("present"), late: c("late"), absent: c("absent"), excused: c("excused"), pct: rows.length ? +((rows.length - c("absent")) * 100 / rows.length).toFixed(1) : null } };
  }
  if ((r = m(/^\/api\/students\/(\d+)\/restore$/))) { const s = { ...body, id: +r[1], rel: 0.95 }; db.students.push(s); return { student: studentOut(s) }; }
  if ((r = m(/^\/api\/students\/(\d+)\/timeline$/))) return timeline(+r[1], q.get("day") || today);
  if ((r = m(/^\/api\/students\/(\d+)\/visits$/))) {
    const sid = +r[1], page = +(q.get("page") || 1), size = +(q.get("size") || 50), lid = q.get("location_id");
    const all = db.visits.filter((v: Any) => v.student_id === sid).sort((a: Any, b: Any) => b.first_seen.localeCompare(a.first_seen));
    const f = all.filter((v: Any) => !lid || v.location_id === +lid);
    const agg: Record<number, [number, number]> = {};
    all.forEach((v: Any) => { const g = (agg[v.location_id] ??= [0, 0]); g[0]++; g[1] += (+new Date(v.last_seen) - +new Date(v.first_seen)) / 1000; });
    return { total: f.length, page, items: f.slice((page - 1) * size, page * size).map(visitOut), places: Object.entries(agg).map(([l, [n, s]]) => ({ location: label(loc(+l)), visits: n, hours: +(s / 3600).toFixed(1) })).sort((a, b) => b.hours - a.hours).slice(0, 6) };
  }
  if ((r = m(/^\/api\/students\/(\d+)\/faces(\/upload)?$/))) { const n = body?.photos?.length ?? 1; for (let i = 0; i < n; i++) db.faces.push({ id: nid(), student_id: +r[1], source: "photo", quality: 0.8, face_px: 150, created_at: iso(new Date()) }); return { faces: Array.from({ length: n }, (_, i) => ({ source: `Photo ${i + 1}`, ok: true, message: "Added" })) }; }
  if ((r = m(/^\/api\/students\/(\d+)\/faces\/from-camera\/(\d+)$/))) { db.faces.push({ id: nid(), student_id: +r[1], source: "camera", quality: 0.5, face_px: 64, created_at: iso(new Date()) }); return { ok: true, face_px: 64 }; }
  if ((r = m(/^\/api\/students\/(\d+)\/faces\/(\d+)$/))) { db.faces = db.faces.filter((f: Any) => f.id !== +r![2]); return { ok: true }; }

  // campus
  if (p === "/api/locations") { if (method === "POST") { const l = { id: nid(), ...body, map: { x: body.map_x, y: body.map_y, w: body.map_w, h: body.map_h } }; db.locations.push(l); return { ...l, label: label(l) }; } return db.locations.map((l: Any) => ({ ...l, label: label(l) })); }
  if ((r = m(/^\/api\/locations\/(\d+)$/))) { const l = loc(+r[1]); Object.assign(l, body, { map: { x: body.map_x, y: body.map_y, w: body.map_w, h: body.map_h } }); return { ...l, label: label(l) }; }
  if (p === "/api/cameras") { if (method === "POST") { const c = { id: nid(), ...body, source: body.source.startsWith("demo") ? body.source : body.source }; db.cameras.push(c); return camOut(c); } return db.cameras.map(camOut); }
  if (p === "/api/cameras/test") { await sleep(900); return { ok: false, message: "Demo mode can't reach cameras. On the school PC this shows a live preview.", preview: null }; }
  if ((r = m(/^\/api\/cameras\/(\d+)$/))) { const c = db.cameras.find((x: Any) => x.id === +r![1]); if (method === "DELETE") { db.cameras = db.cameras.filter((x: Any) => x !== c); return { ok: true }; } Object.assign(c, body); return camOut(c); }
  if (p === "/api/classes") { if (method === "POST") { const c = { id: nid(), ...body }; db.classes.push(c); return classOut(c); } const cids = me.role === "teacher" ? teacherClasses() : null; return db.classes.filter((c: Any) => !cids || cids.has(c.id)).map(classOut); }
  if ((r = m(/^\/api\/classes\/(\d+)$/))) { const c = cls(+r[1]); Object.assign(c, body); return classOut(c); }
  if (p === "/api/periods") {
    if (method === "POST") { const x = { id: nid(), ...body }; db.periods.push(x); return periodOut(x); }
    const cid = q.get("class_id");
    return db.periods.filter((x: Any) => (!cid || x.class_id === +cid)).sort((a: Any, b: Any) => a.weekday - b.weekday || a.start.localeCompare(b.start)).map(periodOut);
  }
  if ((r = m(/^\/api\/periods\/(\d+)$/))) { const x = db.periods.find((y: Any) => y.id === +r![1]); if (method === "DELETE") { db.periods = db.periods.filter((y: Any) => y !== x); return { ok: true }; } Object.assign(x, body); return periodOut(x); }

  // attendance
  if (p === "/api/attendance/roster") {
    const cid = +q.get("class_id")!, day = q.get("day") || today, d = new Date(day + "T12:00:00"), wd = weekday(d), now = new Date();
    const periods = db.periods.filter((x: Any) => x.class_id === cid && x.weekday === wd).sort((a: Any, b: Any) => a.start.localeCompare(b.start));
    const live = liveVisits(null);
    return { day, class_id: cid,
      periods: periods.map((x: Any) => ({ id: x.id, subject: x.subject, start: x.start, end: x.end, location: label(loc(x.location_id)), state: day < today || (day === today && x.end < hm(now)) ? "done" : day === today && x.start <= hm(now) ? "live" : "upcoming" })),
      students: db.students.filter((s: Any) => s.class_id === cid).sort((a: Any, b: Any) => a.name.localeCompare(b.name)).map((s: Any) => {
        const rows = db.attendance.filter((a: Any) => a.student_id === s.id && a.day === day);
        const cells: Any = {};
        periods.forEach((x: Any) => { const a = rows.find((y: Any) => y.period_id === x.id); cells[x.id] = a ? { status: a.status, first_seen: a.first_seen?.slice(11, 16) ?? null, source: a.source, note: null } : null; });
        const dr = rows.find((y: Any) => y.period_id === null), v = live.get(s.id);
        return { id: s.id, name: s.name, reg_no: s.reg_no, photo: null, day_status: dr?.status ?? null, first_seen: dr?.first_seen?.slice(11, 16) ?? null, now: v ? label(loc(v.location_id)) : null, cells };
      }) };
  }
  if (p === "/api/attendance/mark") {
    const row = db.attendance.find((a: Any) => a.student_id === body.student_id && a.day === body.day && a.period_id === (body.period_id ?? null));
    const prev = row ? { status: row.status } : null;
    if (!body.status) db.attendance = db.attendance.filter((a: Any) => a !== row);
    else if (row) Object.assign(row, { status: body.status, source: "manual" });
    else db.attendance.push({ id: nid(), student_id: body.student_id, day: body.day, period_id: body.period_id ?? null, status: body.status, source: "manual" });
    return { ok: true, previous: prev };
  }
  if (p === "/api/attendance/bulk") {
    let n = 0;
    db.students.filter((s: Any) => s.class_id === body.class_id).forEach((s: Any) => { if (!db.attendance.some((a: Any) => a.student_id === s.id && a.day === body.day && a.period_id === body.period_id)) { db.attendance.push({ id: nid(), student_id: s.id, day: body.day, period_id: body.period_id, status: body.status, source: "manual" }); n++; } });
    return { updated: n };
  }
  if ((r = m(/^\/api\/attendance\/student\/(\d+)$/))) return studentAttendance(+r[1]);
  if (p === "/api/reports/attendance.csv") {
    const cid = +q.get("class_id")!, s0 = q.get("start")!, e0 = q.get("end")!;
    const ids = db.students.filter((s: Any) => s.class_id === cid);
    const lines = ["Date,Register No,Name,Subject,Status,First seen,Source", ...db.attendance.filter((a: Any) => a.period_id && a.day >= s0 && a.day <= e0 && ids.some((s: Any) => s.id === a.student_id))
      .map((a: Any) => { const s = ids.find((x: Any) => x.id === a.student_id); return [a.day, s.reg_no, s.name, db.periods.find((x: Any) => x.id === a.period_id)?.subject, a.status, a.first_seen?.slice(11, 16) ?? "", a.source].join(","); })];
    return new Blob([lines.join("\n")], { type: "text/csv" });
  }
  if ((r = m(/^\/api\/reports\/student\/(\d+)\.pdf$/))) {
    const s = db.students.find((x: Any) => x.id === +r![1]), a = studentAttendance(s.id);
    return minimalPdf([`CampusLens - Attendance report`, `${s.name}  ${s.reg_no}  ${cls(s.class_id)?.name}`, `Attendance: ${a.summary.pct}%  (${a.summary.attended}/${a.summary.total})  Late: ${a.summary.late}`, "", "Subject-wise:", ...a.subjects.map((x: Any) => `  ${x.subject}: ${x.pct}% (${x.attended}/${x.total})`), "", "Demo export. The installed app makes a fully styled PDF."]);
  }

  // alerts / search
  if (p === "/api/alerts") { const items = alertsFor(+(q.get("limit") || 100), q.get("unresolved") === "true", q.get("kind")); return { items, unread: items.filter((a: Any) => !a.read).length }; }
  if (p === "/api/alerts/read-all") { alertsFor(500).forEach((a: Any) => db.reads.add(`${me.id}:${a.id}`)); return { ok: true }; }
  if ((r = m(/^\/api\/alerts\/(\d+)\/read$/))) { db.reads.add(`${me.id}:${r[1]}`); return { ok: true }; }
  if ((r = m(/^\/api\/alerts\/(\d+)\/resolve$/))) { const a = db.alerts.find((x: Any) => x.id === +r![1]); a.resolved = q.get("resolved") !== "false"; return { ok: true }; }
  if (p === "/api/search") {
    const qq = (q.get("q") || "").toLowerCase();
    const staff = me.role === "admin" || me.role === "teacher";
    return { students: db.students.filter((s: Any) => (!vis || vis.has(s.id)) && (s.name.toLowerCase().includes(qq) || s.reg_no.toLowerCase().includes(qq))).slice(0, 8).map((s: Any) => ({ id: s.id, name: s.name, reg_no: s.reg_no, photo: null, class_name: cls(s.class_id)?.name })),
      locations: staff ? db.locations.filter((l: Any) => l.name.toLowerCase().includes(qq) || l.floor.toLowerCase().includes(qq)).slice(0, 6).map((l: Any) => ({ id: l.id, label: label(l), kind: l.kind })) : [],
      cameras: staff ? db.cameras.filter((c: Any) => c.name.toLowerCase().includes(qq)).slice(0, 5).map((c: Any) => ({ id: c.id, name: c.name, location: label(loc(c.location_id)) })) : [] };
  }

  // admin
  if (p === "/api/admin/users") {
    if (method === "POST") { const usr = { id: nid(), ...body, active: true }; db.users.push(usr); return usr; }
    const role = q.get("role");
    return db.users.filter((x: Any) => !role || x.role === role).map((x: Any) => ({ ...x, password: undefined, children: x.children ?? [], created_at: iso(new Date()) }));
  }
  if ((r = m(/^\/api\/admin\/users\/(\d+)$/))) { const usr = db.users.find((x: Any) => x.id === +r![1]); if (method === "DELETE") { if (usr.id === me.id) throw new HttpErr(400, "You can't delete yourself"); db.users = db.users.filter((x: Any) => x !== usr); return { ok: true }; } Object.assign(usr, body, body.password ? {} : { password: usr.password }); return usr; }
  if (p === "/api/admin/settings") { if (method === "PUT") Object.assign(db.settings, body); return { ...db.settings }; }
  if (p === "/api/admin/system") return { models_ready: true, providers: ["CPUExecutionProvider"], gallery_students: new Set(db.faces.map((f: Any) => f.student_id)).size, embeddings: db.faces.length, database: "Demo (in browser)", cpu: navigator.hardwareConcurrency || 4, platform: "Browser demo", python: "-", demo_students: 0 };
  if (p === "/api/admin/audit") return [{ id: 1, user: "Administrator", action: "login", detail: "admin", ts: iso(new Date()) }, { id: 2, user: "System", action: "demo.seed", detail: "45 students, 30 days of history", ts: iso(new Date(Date.now() - 3600e3)) }];
  if (p === "/api/admin/clear-demo") return { removed: 0 };

  throw new HttpErr(404, `Demo: ${method} ${p} not available`);
}

// ------------------------------------------------------------------ simulated live feed
type Fn = (e: Any) => void;
const subs = new Set<Fn>();
let started = false;
export const demoBus = {
  on(fn: Fn) {
    subs.add(fn);
    if (!started) { started = true; setInterval(tick, 5500); }
  },
};
function tick() {
  if (!me) return;
  // keep the people already on campus 'live'
  const fresh = iso(new Date());
  db.visits.filter((v: Any) => isLive(v.last_seen)).slice(0, 8).forEach((v: Any) => { if (rnd() < 0.5) v.last_seen = fresh; });
  const todayK = dayIso(new Date());
  const pool = db.students.filter((x: Any) => db.attendance.some((a: Any) => a.student_id === x.id && a.day === todayK && a.period_id === null));
  if (!pool.length) return;
  const s: Any = pick(pool);
  if (!s.consent) return;
  const room: Any = pick(db.locations.filter((l: Any) => l.kind !== "restricted"));
  const now = new Date();
  const last = lastVisit(s.id);
  if (last && last.location_id === room.id && isLive(last.last_seen)) last.last_seen = iso(now);
  else db.visits.push({ id: nid(), student_id: s.id, location_id: room.id, camera_id: db.cameras.find((c: Any) => c.location_id === room.id)?.id, first_seen: iso(now), last_seen: iso(now), sightings: 1, best_conf: 0.7 + rnd() * 0.28 });
  const ev = { type: "sighting", student_id: s.id, name: s.name, location: label(room), location_id: room.id, confidence: +(0.7 + rnd() * 0.28).toFixed(2), face_px: pick([16, 22, 28, 40, 64]), ts: iso(now), snapshot: null };
  const v = visible();
  if (!v || v.has(s.id)) subs.forEach((f) => f(ev));
  if (rnd() < 0.06 && me.role === "admin") {
    const a = { id: nid(), kind: "unknown_face", severity: "warn", title: "Unknown person detected", message: `An unregistered face at ${label(room)}.`, student_id: null, location_id: room.id, audience: "admin", ts: iso(now), resolved: false, snapshot: null };
    db.alerts.push(a);
    subs.forEach((f) => f({ type: "alert", ...a }));
  }
}
