import { ArrowLeft, Camera, Download, Pencil, Phone, Plus, Radio, ScanFace, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MeterRows, Ring } from "../components/charts";
import { CalendarHeat, kindIcon, WebcamCapture } from "../components/domain";
import { useToast } from "../components/toast";
import { Avatar, Badge, Button, Card, CardHeader, Modal, Select, Skeleton, Tabs } from "../components/ui";
import { api, authed, download } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import type { Camera as Cam, Student } from "../lib/types";
import { ago, fmtDate } from "../lib/utils";
import { StudentForm } from "./Enroll";
import { HistoryPanel } from "./History";

const SRC_LABEL: Record<string, string> = { id_card: "ID card", photo: "Photo", webcam: "Webcam", camera: "CCTV (self-learned)" };

export default function StudentProfile() {
  const { id } = useParams();
  const sid = Number(id);
  const { me } = useAuth();
  const admin = me!.role === "admin";
  const nav = useNavigate();
  const toast = useToast();
  const { data: s, loading, setData, reload } = useApi<Student>(`/api/students/${sid}`, [sid]);
  const { data: att } = useApi<any>(`/api/attendance/student/${sid}`, [sid]);
  const [tab, setTab] = useState<"overview" | "history" | "attendance">("overview");
  const [edit, setEdit] = useState(false);
  const [addFace, setAddFace] = useState(false);

  if (loading || !s) return <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-72" /></div>;
  const removeFace = async (fid: number) => {
    const prev = s.face_samples;
    setData({ ...s, face_samples: prev!.filter((f) => f.id !== fid), faces: s.faces - 1 });
    await api(`/api/students/${sid}/faces/${fid}`, { method: "DELETE" });
    toast.push({ title: "Face sample removed" });
  };
  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-3 flex items-center gap-1.5 text-sm text-muted hover:text-[var(--fg)]"><ArrowLeft size={15} /> Back</button>
      <Card className="relative overflow-hidden p-5">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-coral/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <Avatar name={s.name} src={s.photo} size={84} ring={s.last_seen?.live ? "var(--color-teal)" : undefined} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight">{s.name}</h1>
            <p className="text-sm text-muted tnum">{s.reg_no} · {s.class_name ?? "No class"}{s.age ? ` · ${s.age} yrs` : ""}{s.gender ? ` · ${s.gender}` : ""}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {s.last_seen ? <Badge tone={s.last_seen.live ? "teal" : "neutral"}>{s.last_seen.live ? <Radio size={12} /> : kindIcon(s.last_seen.kind, 12)} {s.last_seen.location} · {s.last_seen.live ? "now" : ago(s.last_seen.ts)}</Badge> : <Badge>Not seen yet</Badge>}
              <Badge tone={s.faces ? "teal" : "warn"}><ScanFace size={12} /> {s.faces} face sample{s.faces === 1 ? "" : "s"}</Badge>
              {!s.consent && <Badge tone="warn">Location tracking off</Badge>}
              {!s.active && <Badge tone="danger">Inactive</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Download size={16} />} onClick={() => download(`/api/reports/student/${sid}.pdf`, `${s.reg_no}_report.pdf`)}>Report</Button>
            {admin && <Button icon={<Pencil size={16} />} onClick={() => setEdit(true)}>Edit</Button>}
          </div>
        </div>
      </Card>

      <div className="my-3"><Tabs value={tab} onChange={setTab} items={[{ key: "overview", label: "Overview" }, { key: "history", label: "Location history" }, { key: "attendance", label: "Attendance" }]} /></div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <Card>
            <CardHeader title="Details" sub="From the ID card, editable" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5 text-sm">
              {[["Date of birth", s.dob ? fmtDate(s.dob, { day: "numeric", month: "short", year: "numeric" }) : "—"], ["Blood group", s.blood_group], ["Department", s.department], ["Valid till", s.valid_till],
                ["Phone", s.phone], ["Guardian", s.guardian_name], ["Guardian phone", s.guardian_phone], ["Student login", s.login?.split("@")[0]?.toUpperCase()]].map(([k, v]) => (
                <div key={k as string}><dt className="text-xs text-muted">{k}</dt><dd className="mt-0.5 truncate">{v || "—"}</dd></div>
              ))}
              {s.address && <div className="col-span-2"><dt className="text-xs text-muted">Address</dt><dd className="mt-0.5">{s.address}</dd></div>}
            </dl>
            {s.parents && s.parents.length > 0 && (
              <div className="border-t border-line px-5 py-3">
                <p className="mb-2 text-xs text-muted">Parent accounts</p>
                {s.parents.map((p) => <div key={p.id} className="flex items-center gap-2 text-sm"><Phone size={13} className="text-muted" /> {p.name} <span className="text-muted">{p.phone}</span></div>)}
              </div>
            )}
            {s.id_card && <div className="px-5 pb-5"><img src={authed(s.id_card)} className="w-full rounded-[14px] border border-line" alt="ID card" /></div>}
          </Card>
          <Card>
            <CardHeader title="Face samples" sub="More angles = better far-away recognition" action={admin && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAddFace(true)}>Add</Button>} />
            <ul className="divide-y divide-[var(--line)] px-5 pb-3">
              {s.face_samples?.length === 0 && <li className="py-4 text-sm text-muted">No face data yet. Add photos so cameras can recognise {s.name.split(" ")[0]}.</li>}
              {s.face_samples?.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-line text-muted">{f.source === "camera" ? <Camera size={15} /> : f.source === "id_card" ? <ScanFace size={15} /> : <Upload size={15} />}</span>
                  <span className="min-w-0 flex-1"><span className="block text-sm">{SRC_LABEL[f.source] ?? f.source}</span><span className="text-xs text-muted tnum">{f.face_px}px · quality {Math.round(f.quality * 100)} · {fmtDate(f.created_at)}</span></span>
                  {admin && <button onClick={() => removeFace(f.id)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-absent/10 hover:text-absent" aria-label="Remove sample"><Trash2 size={14} /></button>}
                </li>
              ))}
            </ul>
            <p className="px-5 pb-4 text-[11px] text-muted">CCTV samples are added automatically when a camera is very sure it's them. This teaches the system how they look from far away.</p>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-5">
              <Ring value={s.attendance_30d?.pct ?? null} label="last 30 days" />
              <div className="space-y-1 text-sm tnum">
                <div><span className="inline-block w-16 text-muted">Present</span> {s.attendance_30d?.present}</div>
                <div><span className="inline-block w-16 text-muted">Late</span> {s.attendance_30d?.late}</div>
                <div><span className="inline-block w-16 text-muted">Absent</span> {s.attendance_30d?.absent}</div>
              </div>
            </div>
            {att && <div className="mt-5"><MeterRows rows={att.subjects.slice(0, 6).map((x: any) => ({ label: x.subject, value: x.pct }))} /></div>}
          </Card>
        </div>
      )}
      {tab === "history" && <HistoryPanel sid={sid} />}
      {tab === "attendance" && att && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <Card className="xl:col-span-2"><CardHeader title="Calendar" sub="Last 13 weeks" /><div className="px-5 pb-5"><CalendarHeat days={att.days} /></div></Card>
          <Card><CardHeader title="By subject" /><div className="px-5 pb-5"><MeterRows rows={att.subjects.map((x: any) => ({ label: x.subject, value: x.pct, sub: `${x.attended}/${x.total}` }))} /></div></Card>
        </div>
      )}

      <Modal open={edit} onClose={() => setEdit(false)} title="Edit student" wide>
        <StudentForm initial={s} onSaved={(st) => { setData({ ...s, ...st }); setEdit(false); reload(); }} />
      </Modal>
      <AddFaceModal open={addFace} onClose={() => setAddFace(false)} sid={sid} onDone={reload} />
    </div>
  );
}

function AddFaceModal({ open, onClose, sid, onDone }: { open: boolean; onClose: () => void; sid: number; onDone: () => void }) {
  const [mode, setMode] = useState<"webcam" | "upload" | "cctv">("webcam");
  const [shots, setShots] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [cam, setCam] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { data: cams } = useApi<Cam[]>(open ? "/api/cameras" : null, [open]);
  const report = (r: any) => {
    const ok = r.faces.filter((f: any) => f.ok).length;
    toast.push({ title: `${ok} of ${r.faces.length} photos added`, body: r.faces.filter((f: any) => !f.ok).map((f: any) => `${f.source}: ${f.message}`).join(" · ") || undefined, tone: ok ? "success" : "error" });
  };
  const save = async () => {
    setBusy(true);
    try {
      if (mode === "webcam") report(await api(`/api/students/${sid}/faces`, { body: { photos: shots } }));
      if (mode === "upload") { const fd = new FormData(); Array.from(file.current!.files || []).forEach((f) => fd.append("files", f)); report(await api(`/api/students/${sid}/faces/upload`, { form: fd })); }
      if (mode === "cctv") { const r: any = await api(`/api/students/${sid}/faces/from-camera/${cam}`, { method: "POST" }); toast.push({ title: `Face captured from CCTV (${r.face_px}px)` }); }
      setShots([]); onDone(); onClose();
    } catch (e: any) { toast.push({ title: "Couldn't add face", body: e.message, tone: "error" }); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="Add face samples" wide footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save} disabled={mode === "webcam" ? !shots.length : mode === "cctv" ? !cam : false}>Save</Button></>}>
      <Tabs value={mode} onChange={setMode} items={[{ key: "webcam", label: "Webcam" }, { key: "upload", label: "Upload photos" }, { key: "cctv", label: "From a CCTV camera" }]} className="mb-4" />
      {mode === "webcam" && open && (
        <>
          <WebcamCapture count={shots.length} onCapture={(d) => setShots((s) => [...s, d].slice(-5))} />
          <div className="mt-3 flex gap-2">{shots.map((s, i) => <img key={i} src={s} className="size-16 rounded-xl object-cover" alt="" />)}</div>
        </>
      )}
      {mode === "upload" && <div className="rounded-[18px] border-2 border-dashed border-[var(--line)] p-8 text-center"><Upload className="mx-auto mb-2 text-muted" /><input ref={file} type="file" accept="image/*" multiple className="text-sm" /><p className="mt-2 text-xs text-muted">Clear, front-facing photos. 3-5 photos from slightly different angles work best.</p></div>}
      {mode === "cctv" && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Ask the student to stand in front of the camera, then save. This captures how they look on that camera, which helps most for far-away recognition.</p>
          <Select value={cam} onChange={(e) => setCam(e.target.value)}><option value="">Choose a camera…</option>{cams?.filter((c) => c.status.online).map((c) => <option key={c.id} value={c.id}>{c.name} · {c.location}</option>)}</Select>
          {cams && !cams.some((c) => c.status.online) && <p className="text-xs text-late">No camera is online right now.</p>}
        </div>
      )}
    </Modal>
  );
}
