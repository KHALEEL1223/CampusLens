import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, CheckCircle2, CreditCard, FileStack, KeyRound, PenLine, ScanFace, ScanLine, Sparkles, Upload, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { WebcamCapture } from "../components/domain";
import { useToast } from "../components/toast";
import { Badge, Button, Card, CardHeader, Input, PageHeader, Select, T, Tabs, Toggle } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import type { SchoolClass, Student } from "../lib/types";
import { cx } from "../lib/utils";

type Fields = Partial<Student> & { [k: string]: any };

function DropZone({ onFiles, multiple, children }: { onFiles: (f: File[]) => void; multiple?: boolean; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"))); }}
      onClick={() => ref.current?.click()} role="button" tabIndex={0}
      className={cx("grid cursor-pointer place-items-center rounded-[22px] border-2 border-dashed p-10 text-center transition-colors duration-200", over ? "border-coral bg-coral/5" : "border-[var(--line)] hover:border-coral/50")}>
      <input ref={ref} type="file" accept="image/*" capture="environment" multiple={multiple} hidden onChange={(e) => onFiles(Array.from(e.target.files || []))} />
      {children}
    </div>
  );
}

export function StudentForm({ initial, tempId, facePreview, onSaved }: { initial: Fields; tempId?: string; facePreview?: string; onSaved: (s: Student, extra?: any) => void }) {
  const [f, setF] = useState<Fields>({ consent: true, active: true, ...initial });
  const [photos, setPhotos] = useState<string[]>([]);
  const [cam, setCam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { data: classes } = useApi<SchoolClass[]>("/api/classes");
  const toast = useToast();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value || null });
  const save = async () => {
    if (!f.name || !f.reg_no) { setErr("Name and register number are required"); return; }
    setBusy(true); setErr("");
    try {
      const body = { ...f, class_id: f.class_id ? Number(f.class_id) : null, age: f.age ? Number(f.age) : null, temp_id: tempId, photos, create_logins: true };
      const r: any = initial.id ? await api(`/api/students/${initial.id}`, { method: "PUT", body }) : await api("/api/students", { body });
      const bad = (r.faces || []).filter((x: any) => !x.ok);
      if (bad.length) toast.push({ title: "Some photos weren't used", body: bad.map((b: any) => `${b.source}: ${b.message}`).join(" · "), tone: "info" });
      onSaved(r.student, r);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Full name *" value={f.name ?? ""} onChange={set("name")} />
        <Input label="Register number *" value={f.reg_no ?? ""} onChange={set("reg_no")} className="font-mono uppercase" />
        <Input label="Date of birth" type="date" value={f.dob ?? ""} onChange={set("dob")} />
        <Input label="Age" type="number" value={f.age ?? ""} onChange={set("age")} hint={f.dob ? "Worked out from date of birth" : undefined} />
        <Select label="Class" value={f.class_id ?? ""} onChange={set("class_id")}><option value="">—</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Input label="Department / course" value={f.department ?? ""} onChange={set("department")} />
        <Select label="Gender" value={f.gender ?? ""} onChange={set("gender")}><option value="">—</option><option>Female</option><option>Male</option><option>Other</option></Select>
        <Input label="Blood group" value={f.blood_group ?? ""} onChange={set("blood_group")} />
        <Input label="Student phone" value={f.phone ?? ""} onChange={set("phone")} />
        <Input label="Valid till" value={f.valid_till ?? ""} onChange={set("valid_till")} />
        <Input label="Parent / guardian name" value={f.guardian_name ?? ""} onChange={set("guardian_name")} />
        <Input label="Parent phone" value={f.guardian_phone ?? ""} onChange={set("guardian_phone")} hint="Used as the parent's login" />
      </div>
      <Input label="Address" value={f.address ?? ""} onChange={set("address")} />
      <div className="glass rounded-[18px] p-4">
        <Toggle checked={!!f.consent} onChange={(v) => setF({ ...f, consent: v })} label="Location tracking consent" hint="Off = attendance only; no location history is stored." />
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium">Extra face photos <span className="text-muted font-normal">(recommended for far cameras)</span></span>
          <Button size="sm" variant={cam ? "ghost" : "soft"} icon={<ScanFace size={14} />} onClick={() => setCam(!cam)}>{cam ? "Close webcam" : "Use webcam"}</Button>
        </div>
        <AnimatePresence>{cam && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><WebcamCapture count={photos.length} onCapture={(d) => setPhotos((p) => [...p, d].slice(-5))} /></motion.div>}</AnimatePresence>
        <div className="mt-2 flex flex-wrap gap-2">
          {facePreview && <div className="relative"><img src={facePreview} className="size-16 rounded-xl object-cover ring-2 ring-teal" alt="From ID card" /><span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-teal px-1 text-[9px] font-bold text-white">CARD</span></div>}
          {photos.map((p, i) => (
            <div key={i} className="group relative"><img src={p} className="size-16 rounded-xl object-cover" alt="" />
              <button onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute -right-1 -top-1 hidden size-5 place-items-center rounded-full bg-absent text-white group-hover:grid"><X size={11} /></button></div>
          ))}
        </div>
      </div>
      {err && <p className="flex items-center gap-2 text-sm text-absent"><AlertTriangle size={15} /> {err}</p>}
      <div className="flex justify-end gap-2"><Button variant="primary" loading={busy} onClick={save} icon={<Check size={16} />}>{initial.id ? "Save changes" : "Enrol student"}</Button></div>
    </div>
  );
}

function ScanFlow({ onDone }: { onDone: (r: any) => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [scan, setScan] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const onFiles = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setImg(URL.createObjectURL(file)); setScan(null); setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      setScan(await api("/api/students/scan-id", { form: fd }));
    } catch (e: any) { toast.push({ title: "Couldn't read the card", body: e.message, tone: "error" }); setImg(null); }
    setBusy(false);
  }, []);
  if (!img) return (
    <DropZone onFiles={onFiles}>
      <div className="grid size-14 place-items-center rounded-2xl bg-coral/10 text-coral"><CreditCard size={26} /></div>
      <p className="mt-3 font-display text-lg font-semibold">Drop an ID card photo</p>
      <p className="mt-1 max-w-sm text-sm text-muted">or click to choose / take a photo. Name, age, register number and other details are read automatically, and the face is taken from the card.</p>
    </DropZone>
  );
  const fl = scan?.fields ?? {};
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,380px)_1fr]">
      <div>
        <div className="relative overflow-hidden rounded-[20px] border border-line">
          <img src={img} className="w-full" alt="ID card" />
          {busy && <><div className="absolute inset-0 bg-black/20" /><div className="scan-line" style={{ height: "30%" }} /><div className="absolute inset-x-0 bottom-3 text-center"><Badge className="bg-black/60 text-white"><ScanLine size={12} /> Reading card…</Badge></div></>}
        </div>
        {scan && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={T.base} className="mt-3 space-y-2">
            <div className="flex items-center gap-3 rounded-[16px] bg-line p-3">
              {scan.face ? <img src={scan.face.preview} className="size-14 rounded-xl object-cover" alt="" /> : <span className="grid size-14 place-items-center rounded-xl bg-late/15 text-late"><AlertTriangle size={18} /></span>}
              <div className="text-sm">{scan.face ? <><b>Face found</b><div className="text-xs text-muted">{scan.face.size}px · quality {Math.round(scan.face.quality * 100)}</div></> : <><b>No face found on card</b><div className="text-xs text-muted">Add webcam photos below.</div></>}</div>
            </div>
            {scan.duplicate && <div className="rounded-[14px] bg-late/12 p-3 text-sm text-late"><b>Possible duplicate:</b> this face looks like {scan.duplicate.name} ({Math.round(scan.duplicate.similarity * 100)}%).</div>}
            {scan.reg_exists && <div className="rounded-[14px] bg-absent/10 p-3 text-sm text-absent">Register number already belongs to {scan.reg_exists.name}.</div>}
            <details className="text-xs text-muted"><summary className="cursor-pointer">Text read from card ({scan.lines.length} lines)</summary><pre className="mt-2 whitespace-pre-wrap rounded-xl bg-line p-2 font-mono">{scan.lines.join("\n")}</pre></details>
            <Button size="sm" variant="ghost" onClick={() => { setImg(null); setScan(null); }}>Scan a different card</Button>
          </motion.div>
        )}
      </div>
      <div>
        {busy ? <div className="space-y-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-10" />)}</div> : scan && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="mb-3 flex items-center gap-2 text-sm"><Sparkles size={15} className="text-coral" /> Filled {Object.keys(fl).length} fields from the card. Check them and fix anything that's off.</div>
            <StudentForm key={scan.temp_id} initial={fl} tempId={scan.temp_id} facePreview={scan.face?.preview} onSaved={(s, r) => onDone({ student: s, ...r })} />
          </motion.div>
        )}
      </div>
    </div>
  );
}

function BulkFlow() {
  const [cls, setCls] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any[] | null>(null);
  const [n, setN] = useState(0);
  const { data: classes } = useApi<SchoolClass[]>("/api/classes");
  const nav = useNavigate();
  const run = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true); setN(files.length); setRes(null);
    const fd = new FormData(); files.forEach((f) => fd.append("files", f));
    try { setRes((await api<any>(`/api/students/bulk-id${cls ? `?class_id=${cls}` : ""}`, { form: fd })).results); } catch (e: any) { setRes([{ file: "Upload", ok: false, message: e.message }]); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="max-w-xs"><Select label="Put everyone in class" value={cls} onChange={(e) => setCls(e.target.value)}><option value="">No class yet</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
      <DropZone onFiles={run} multiple>
        <div className="grid size-14 place-items-center rounded-2xl bg-teal/10 text-teal"><FileStack size={26} /></div>
        <p className="mt-3 font-display text-lg font-semibold">Drop many ID cards at once</p>
        <p className="mt-1 max-w-sm text-sm text-muted">Each card becomes a student with face data, a student login and a parent login. Cards that can't be read are listed so you can add them by hand.</p>
      </DropZone>
      {busy && <div className="flex items-center gap-3 text-sm"><span className="size-4 animate-spin rounded-full border-2 border-coral border-t-transparent" /> Reading {n} cards… (about 1-2 s each)</div>}
      {res && (
        <Card>
          <CardHeader title={`${res.filter((r) => r.ok).length} enrolled, ${res.filter((r) => !r.ok).length} need attention`} />
          <ul className="divide-y divide-[var(--line)] px-5 pb-3">
            {res.map((r, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                {r.ok ? <CheckCircle2 size={17} className="text-present" /> : <AlertTriangle size={17} className="text-late" />}
                <span className="min-w-0 flex-1"><span className="block truncate">{r.ok ? `${r.name} · ${r.reg_no}` : r.file}</span><span className="block truncate text-xs text-muted">{r.message}</span></span>
                {r.ok && <Button size="sm" variant="ghost" onClick={() => nav(`/students/${r.student_id}`)}>Open</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function Enroll() {
  const [mode, setMode] = useState<"scan" | "bulk" | "manual">("scan");
  const [done, setDone] = useState<any>(null);
  const [k, setK] = useState(0);
  const nav = useNavigate();
  return (
    <div>
      <PageHeader title="Enrol students" sub="Register face data and details straight from ID cards" />
      <Tabs value={mode} onChange={(m) => { setMode(m); setDone(null); }} className="mb-3"
        items={[{ key: "scan", label: <span className="flex items-center gap-1.5"><ScanLine size={14} />Scan ID card</span> }, { key: "bulk", label: <span className="flex items-center gap-1.5"><FileStack size={14} />Bulk cards</span> }, { key: "manual", label: <span className="flex items-center gap-1.5"><PenLine size={14} />Manual</span> }]} />
      <Card className="p-5">
        <AnimatePresence mode="wait">
          {done ? (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={T.base} className="py-6 text-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }} className="mx-auto grid size-16 place-items-center rounded-full bg-present/15 text-present"><Check size={30} /></motion.div>
              <h2 className="mt-4 font-display text-2xl font-semibold">{done.student.name} is enrolled</h2>
              <p className="mt-1 text-sm text-muted">{done.student.faces} face sample{done.student.faces === 1 ? "" : "s"} saved. Cameras will start recognising them right away.</p>
              {done.logins && Object.keys(done.logins).length > 0 && (
                <div className="mx-auto mt-5 grid max-w-md gap-2 text-left sm:grid-cols-2">
                  {Object.entries(done.logins).map(([role, l]: any) => (
                    <div key={role} className="rounded-[16px] bg-line p-3 text-sm"><div className="flex items-center gap-1.5 text-xs text-muted"><KeyRound size={12} /> {role} login</div><div className="mt-1 font-mono">{l.login}</div><div className="text-xs text-muted">Password: <span className="font-mono">{l.password}</span></div></div>
                  ))}
                </div>
              )}
              <div className="mt-6 flex justify-center gap-2">
                <Button onClick={() => nav(`/students/${done.student.id}`)}>View profile</Button>
                <Button variant="primary" icon={<Upload size={16} />} onClick={() => { setDone(null); setK(k + 1); }}>Enrol next</Button>
              </div>
            </motion.div>
          ) : (
            <motion.div key={mode + k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={T.fast}>
              {mode === "scan" && <ScanFlow onDone={setDone} />}
              {mode === "bulk" && <BulkFlow />}
              {mode === "manual" && <StudentForm initial={{}} onSaved={(s, r) => setDone({ student: s, ...r })} />}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </div>
  );
}
