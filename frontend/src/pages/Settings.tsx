import { Cpu, Database, KeyRound, ScanFace, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "../components/toast";
import { Badge, Button, Card, CardHeader, Input, Modal, PageHeader, Skeleton, Toggle } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { ago } from "../lib/utils";

export default function Settings() {
  const { data, setData } = useApi<Record<string, string>>("/api/admin/settings");
  const { data: sys, reload: reloadSys } = useApi<any>("/api/admin/system");
  const { data: audit } = useApi<any[]>("/api/admin/audit?limit=30");
  const [dirty, setDirty] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [pw, setPw] = useState({ old: "", new: "" });
  const toast = useToast();
  const v = (k: string) => dirty[k] ?? data?.[k] ?? "";
  const set = (k: string, val: string) => setDirty({ ...dirty, [k]: val });
  const save = async () => {
    const r = await api<Record<string, string>>("/api/admin/settings", { method: "PUT", body: dirty });
    setData(r); setDirty({}); toast.push({ title: "Settings saved" });
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "s" && Object.keys(dirty).length) { e.preventDefault(); save(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [dirty]);
  if (!data) return <Skeleton className="h-96" />;
  const n = Object.keys(dirty).length;
  return (
    <div>
      <PageHeader title="Settings" sub="Recognition, attendance rules and privacy"
        actions={<Button variant="primary" disabled={!n} onClick={save}>{n ? `Save ${n} change${n > 1 ? "s" : ""}` : "Saved"}</Button>} />
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader title="Recognition" icon={<ScanFace size={16} />} />
          <div className="space-y-4 px-5 pb-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input label="Match threshold (clear faces)" type="number" step="0.01" value={v("match_threshold")} onChange={(e) => set("match_threshold", e.target.value)} hint="Higher = stricter. 0.40 is a good start." />
              <Input label="Threshold for far faces" type="number" step="0.01" value={v("small_face_threshold")} onChange={(e) => set("small_face_threshold", e.target.value)} hint="Used only after 5+ frames agree." />
            </div>
            <Toggle checked={v("self_learning") === "1"} onChange={(x) => set("self_learning", x ? "1" : "0")} label="Self-learning from CCTV" hint="When a camera is very sure, it saves that view of the student. Recognition at a distance improves over time." />
            <Toggle checked={v("antispoof") === "1"} onChange={(x) => set("antispoof", x ? "1" : "0")} label="Anti-spoofing" hint="Blocks photos or phone screens held up to a camera (faces 80px+)." />
            <Toggle checked={v("unknown_alerts") === "1"} onChange={(x) => set("unknown_alerts", x ? "1" : "0")} label="Alert on unknown faces" />
          </div>
        </Card>
        <Card>
          <CardHeader title="Attendance rules" icon={<Sparkles size={16} />} />
          <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
            <Input label="School name" value={v("school_name")} onChange={(e) => set("school_name", e.target.value)} />
            <Input label="Required attendance %" type="number" value={v("low_attendance_pct")} onChange={(e) => set("low_attendance_pct", e.target.value)} />
            <Input label="Campus opens" type="time" value={v("campus_open")} onChange={(e) => set("campus_open", e.target.value)} />
            <Input label="Campus closes" type="time" value={v("campus_close")} onChange={(e) => set("campus_close", e.target.value)} hint="Leaving through an exit gate before this alerts parents." />
            <Input label="Late after (minutes)" type="number" value={v("late_grace_min")} onChange={(e) => set("late_grace_min", e.target.value)} />
            <Input label="Count early arrivals (minutes before)" type="number" value={v("early_window_min")} onChange={(e) => set("early_window_min", e.target.value)} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Privacy" icon={<ShieldCheck size={16} />} />
          <div className="space-y-3 px-5 pb-5">
            <Input label="Keep location history for (days)" type="number" value={v("retention_days")} onChange={(e) => set("retention_days", e.target.value)} hint="Older sightings, snapshots and visits are deleted automatically every night." />
            <p className="text-xs text-muted">Students without tracking consent are still marked present, but no location history or snapshots are stored for them. Everything stays on this PC.</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="System" icon={<Cpu size={16} />} />
          <div className="px-5 pb-5 text-sm">
            {!sys ? <Skeleton className="h-24" /> : (
              <dl className="grid grid-cols-2 gap-3">
                <div><dt className="text-xs text-muted">Face models</dt><dd>{sys.models_ready ? <Badge tone="teal">Ready</Badge> : <Badge tone="danger">Missing</Badge>}</dd></div>
                <div><dt className="text-xs text-muted">Database</dt><dd className="flex items-center gap-1.5"><Database size={13} /> {sys.database}</dd></div>
                <div><dt className="text-xs text-muted">Students with face data</dt><dd className="tnum">{sys.gallery_students} ({sys.embeddings} samples)</dd></div>
                <div><dt className="text-xs text-muted">Hardware</dt><dd className="truncate">{sys.cpu} CPU cores{sys.providers?.some((p: string) => p.includes("CUDA") || p.includes("Dml")) ? " + GPU" : ""}</dd></div>
              </dl>
            )}
            {sys?.demo_students > 0 && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-[16px] bg-late/10 p-3">
                <span className="text-xs">Sample school data is loaded ({sys.demo_students} demo students). Clear it before real use.</span>
                <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => setConfirm(true)}>Clear demo data</Button>
              </div>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Change my password" icon={<KeyRound size={16} />} />
          <div className="grid gap-3 px-5 pb-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Input label="Current" type="password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} />
            <Input label="New" type="password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} />
            <Button onClick={async () => { try { await api("/api/auth/password", { body: pw }); setPw({ old: "", new: "" }); toast.push({ title: "Password changed" }); } catch (e: any) { toast.push({ title: e.message, tone: "error" }); } }}>Update</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Activity log" sub="Who changed what" />
          <ul className="scroll-thin max-h-72 divide-y divide-[var(--line)] overflow-y-auto px-5 pb-3 text-sm">
            {audit?.map((a) => <li key={a.id} className="flex justify-between gap-3 py-2"><span className="min-w-0"><b className="font-medium">{a.user}</b> <span className="text-muted">{a.action}</span> <span className="block truncate text-xs text-muted">{a.detail}</span></span><span className="shrink-0 text-xs text-muted">{ago(a.ts)}</span></li>)}
          </ul>
        </Card>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Clear demo data?" footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={async () => { const r: any = await api("/api/admin/clear-demo", { method: "POST" }); setConfirm(false); reloadSys(); toast.push({ title: `Removed ${r.removed} demo students`, body: "Your own students, cameras and places were kept." }); }}>Clear it</Button></>}>
        <p className="text-sm text-muted">This permanently removes the sample students, their history, demo teacher/student/parent accounts and the simulated cameras. Your admin account and anything you added yourself stay.</p>
      </Modal>
    </div>
  );
}
