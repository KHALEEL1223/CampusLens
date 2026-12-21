import { motion } from "motion/react";
import { Plus, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "../components/toast";
import { Button, Card, CardHeader, Input, Modal, PageHeader, Select, Skeleton, T } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import type { Location, Period, SchoolClass } from "../lib/types";
import { cx } from "../lib/utils";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SUBJ_HUE = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return [14, 168, 36, 200, 330, 96][h % 6]; };

export default function Classes() {
  const { data: classes, reload } = useApi<SchoolClass[]>("/api/classes");
  const { data: locs } = useApi<Location[]>("/api/locations");
  const { data: teachers } = useApi<any[]>("/api/admin/users?role=teacher");
  const [cls, setCls] = useState<number | null>(null);
  useEffect(() => { if (!cls && classes?.length) setCls(classes[0].id); }, [classes]);
  const { data: periods, reload: reloadP } = useApi<Period[]>(cls ? `/api/periods?class_id=${cls}` : null, [cls]);
  const [editP, setEditP] = useState<Partial<Period> | null>(null);
  const [editC, setEditC] = useState<Partial<SchoolClass> | null>(null);
  const toast = useToast();
  const saveP = async () => {
    const b = { ...editP, class_id: cls, weekday: Number(editP!.weekday), location_id: editP!.location_id ? Number(editP!.location_id) : null, teacher_id: editP!.teacher_id ? Number(editP!.teacher_id) : null };
    try { await api(editP!.id ? `/api/periods/${editP!.id}` : "/api/periods", { method: editP!.id ? "PUT" : "POST", body: b }); setEditP(null); reloadP(); toast.push({ title: "Timetable saved" }); }
    catch (e: any) { toast.push({ title: "Couldn't save", body: e.message, tone: "error" }); }
  };
  const delP = async (p: Period) => {
    await api(`/api/periods/${p.id}`, { method: "DELETE" }); setEditP(null); reloadP();
    toast.push({ title: `${p.subject} removed`, undo: async () => { await api("/api/periods", { body: p }); reloadP(); } });
  };
  const saveC = async () => {
    const b = { name: editC!.name, home_location_id: editC!.home_location_id ? Number(editC!.home_location_id) : null, teacher_id: editC!.teacher_id ? Number(editC!.teacher_id) : null };
    await api(editC!.id ? `/api/classes/${editC!.id}` : "/api/classes", { method: editC!.id ? "PUT" : "POST", body: b }); setEditC(null); reload();
  };
  const slots = Array.from(new Set((periods ?? []).map((p) => `${p.start}-${p.end}`))).sort();
  return (
    <div>
      <PageHeader title="Classes & timetable" sub="The timetable tells CampusLens which room each class should be in, so period attendance marks itself."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditC({ name: "" })}>New class</Button>} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[280px_1fr]">
        <Card className="p-2">
          {!classes ? <Skeleton className="h-40" /> : classes.map((c) => (
            <button key={c.id} onClick={() => setCls(c.id)} onDoubleClick={() => setEditC(c)} className={cx("relative flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left", cls === c.id ? "" : "hover:bg-line")}>
              {cls === c.id && <motion.span layoutId="cls-sel" transition={T.base} className="absolute inset-0 rounded-[14px] bg-coral/10 ring-1 ring-coral/30" />}
              <span className="relative min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-muted">{c.teacher ?? "No class teacher"} · {c.home_location ?? "No room"}</span></span>
              <span className="relative flex items-center gap-1 text-xs text-muted"><Users size={12} />{c.students}</span>
            </button>
          ))}
          {cls && <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={() => setEditC(classes!.find((c) => c.id === cls)!)}>Edit selected class</Button>}
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Weekly timetable" sub="Click a slot to edit, or add a period" action={<Button size="sm" icon={<Plus size={14} />} onClick={() => setEditP({ weekday: 0, start: "09:00", end: "09:50", subject: "" })}>Add period</Button>} />
          <div className="scroll-thin overflow-x-auto px-4 pb-4">
            <div className="grid min-w-[760px] gap-1.5" style={{ gridTemplateColumns: `90px repeat(6, minmax(0,1fr))` }}>
              <div />
              {DAYS.map((d) => <div key={d} className="pb-1 text-center text-xs font-medium text-muted">{d}</div>)}
              {slots.map((sl) => (
                <div key={sl} className="contents">
                  <div className="py-2 text-[11px] text-muted tnum">{sl.replace("-", "–")}</div>
                  {DAYS.map((_, wd) => {
                    const p = periods?.find((x) => x.weekday === wd && `${x.start}-${x.end}` === sl);
                    const h = p ? SUBJ_HUE(p.subject) : 0;
                    return p ? (
                      <motion.button key={wd} whileHover={{ y: -1 }} onClick={() => setEditP(p)} className="rounded-[12px] p-2 text-left text-xs" style={{ background: `hsl(${h} 80% 55% / 0.13)` }}>
                        <span className="block truncate font-medium" style={{ color: `hsl(${h} 60% 40%)` }}>{p.subject}</span>
                        <span className="block truncate text-[10px] text-muted">{p.location?.split(" · ")[1] ?? "Any room"}</span>
                      </motion.button>
                    ) : <button key={wd} onClick={() => { const [s, e] = sl.split("-"); setEditP({ weekday: wd, start: s, end: e, subject: "" }); }} className="rounded-[12px] border border-dashed border-[var(--line)] text-muted opacity-0 transition hover:opacity-100">+</button>;
                  })}
                </div>
              ))}
            </div>
            {periods?.length === 0 && <p className="py-8 text-center text-sm text-muted">No periods yet. Add the first one.</p>}
          </div>
        </Card>
      </div>
      <Modal open={!!editP} onClose={() => setEditP(null)} title={editP?.id ? "Edit period" : "Add period"}
        footer={<>{editP?.id && <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => delP(editP as Period)}>Delete</Button>}<Button variant="primary" onClick={saveP}>Save</Button></>}>
        {editP && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="Subject" value={editP.subject ?? ""} onChange={(e) => setEditP({ ...editP, subject: e.target.value })} />
          <Select label="Day" value={editP.weekday} onChange={(e) => setEditP({ ...editP, weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select>
          <Input label="Start" type="time" value={editP.start} onChange={(e) => setEditP({ ...editP, start: e.target.value })} />
          <Input label="End" type="time" value={editP.end} onChange={(e) => setEditP({ ...editP, end: e.target.value })} />
          <Select label="Room (camera location)" value={editP.location_id ?? ""} onChange={(e) => setEditP({ ...editP, location_id: e.target.value as any })}><option value="">Any room</option>{locs?.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select>
          <Select label="Teacher" value={editP.teacher_id ?? ""} onChange={(e) => setEditP({ ...editP, teacher_id: e.target.value as any })}><option value="">—</option>{teachers?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        </div>}
      </Modal>
      <Modal open={!!editC} onClose={() => setEditC(null)} title={editC?.id ? "Edit class" : "New class"} footer={<Button variant="primary" onClick={saveC} disabled={!editC?.name}>Save</Button>}>
        {editC && <div className="space-y-3">
          <Input label="Class name" value={editC.name ?? ""} onChange={(e) => setEditC({ ...editC, name: e.target.value })} placeholder="AI&DS 1-A" />
          <Select label="Home room" value={editC.home_location_id ?? ""} onChange={(e) => setEditC({ ...editC, home_location_id: e.target.value as any })}><option value="">—</option>{locs?.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select>
          <Select label="Class teacher" value={editC.teacher_id ?? ""} onChange={(e) => setEditC({ ...editC, teacher_id: e.target.value as any })}><option value="">—</option>{teachers?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        </div>}
      </Modal>
    </div>
  );
}
