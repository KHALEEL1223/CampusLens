import { AnimatePresence, motion } from "motion/react";
import { CalendarCheck2, ChevronLeft, ChevronRight, Download, Radio, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useToast } from "../components/toast";
import { Avatar, Badge, Button, Card, Empty, Input, PageHeader, Select, Skeleton, StatusPill, T } from "../components/ui";
import { api, download } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useLive } from "../lib/live";
import type { SchoolClass } from "../lib/types";
import { cx, fmtDate, shiftDay, STATUS, todayISO, type Status } from "../lib/utils";

const ORDER: (Status | null)[] = ["present", "late", "absent", "excused", null];

function CellMenu({ value, onPick, onClose }: { value: string | null; onPick: (s: Status | null) => void; onClose: () => void }) {
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <motion.div initial={{ opacity: 0, scale: 0.95, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={T.fast} className="glass-strong absolute left-1/2 top-full z-40 mt-1 w-36 -translate-x-1/2 rounded-[14px] p-1">
        {ORDER.map((s) => (
          <button key={s ?? "clear"} onClick={() => onPick(s)} className={cx("flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-sm hover:bg-line", value === s && "bg-line")}>
            <span className="size-2 rounded-full" style={{ background: s ? STATUS[s].color : "var(--line)" }} />{s ? STATUS[s].label : "Clear"}
            <span className="ml-auto font-mono text-[10px] text-muted">{s ? s[0].toUpperCase() : "⌫"}</span>
          </button>
        ))}
      </motion.div>
    </>
  );
}

export default function Attendance() {
  const [params] = useSearchParams();
  const { data: classes } = useApi<SchoolClass[]>("/api/classes");
  const [cls, setCls] = useState<string>(params.get("class") ?? "");
  const [day, setDay] = useState(todayISO());
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState<string | null>(null);
  const [range, setRange] = useState({ from: shiftDay(todayISO(), -30), to: todayISO() });
  const toast = useToast();
  const nav = useNavigate();
  useEffect(() => { if (!cls && classes?.length) setCls(String(classes[0].id)); }, [classes]);
  const { data, loading, setData, reload } = useApi<any>(cls ? `/api/attendance/roster?class_id=${cls}&day=${day}` : null, [cls, day]);
  useLive((e) => { if (e.type === "sighting" || e.type === "attendance") reload(); });

  const students = useMemo(() => (data?.students ?? []).filter((s: any) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.reg_no.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const summary = useMemo(() => {
    const live = data?.periods.find((p: any) => p.state === "live") ?? data?.periods.filter((p: any) => p.state === "done").slice(-1)[0];
    if (!live) return null;
    const c: Record<string, number> = { present: 0, late: 0, absent: 0, excused: 0, none: 0 };
    data.students.forEach((s: any) => { const v = s.cells[live.id]?.status; c[v ?? "none"]++; });
    return { p: live, c };
  }, [data]);

  const mark = async (sid: number, pid: number | null, status: Status | null) => {
    setMenu(null);
    const prevData = data;
    setData({ ...data, students: data.students.map((s: any) => s.id !== sid ? s : pid ? { ...s, cells: { ...s.cells, [pid]: status ? { status, source: "manual" } : null } } : { ...s, day_status: status }) });
    try {
      const r: any = await api("/api/attendance/mark", { method: "PUT", body: { student_id: sid, day, period_id: pid, status } });
      const name = data.students.find((s: any) => s.id === sid)?.name;
      toast.push({ title: `${name}: ${status ? STATUS[status].label : "cleared"}`, undo: async () => {
        await api("/api/attendance/mark", { method: "PUT", body: { student_id: sid, day, period_id: pid, status: r.previous?.status ?? null } }); reload();
      } });
    } catch (e: any) { setData(prevData); toast.push({ title: "Couldn't save", body: e.message, tone: "error" }); }
  };
  const bulk = async (pid: number, status: Status) => {
    const r: any = await api("/api/attendance/bulk", { body: { class_id: Number(cls), day, period_id: pid, status, only_unmarked: true } });
    reload();
    toast.push({ title: `Marked ${r.updated} unmarked students ${STATUS[status].label.toLowerCase()}` });
  };
  // keyboard: with a menu open, P/L/A/E/Backspace picks
  useEffect(() => {
    if (!menu) return;
    const h = (e: KeyboardEvent) => {
      const [sid, pid] = menu.split(":").map((x) => (x === "day" ? null : Number(x)));
      const k = e.key.toLowerCase();
      const s = k === "p" ? "present" : k === "l" ? "late" : k === "a" ? "absent" : k === "e" ? "excused" : k === "backspace" ? null : undefined;
      if (s !== undefined) { e.preventDefault(); mark(sid!, pid, s as any); }
      if (k === "escape") setMenu(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [menu, data]);

  const cname = classes?.find((c) => String(c.id) === cls)?.name ?? "class";
  return (
    <div>
      <PageHeader title="Attendance register" sub="Filled automatically by cameras. Click any cell to override."
        actions={<Button icon={<Download size={16} />} disabled={!cls} onClick={() => download(`/api/reports/attendance.csv?class_id=${cls}&start=${range.from}&end=${range.to}`, `attendance_${cname}_${range.from}_${range.to}.csv`)}>Export CSV</Button>} />
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52"><Select value={cls} onChange={(e) => setCls(e.target.value)}>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day"><ChevronLeft size={16} /></Button>
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="h-10 rounded-[12px] border border-[var(--line)] bg-[var(--glass-strong)] px-3 text-sm" />
            <Button size="sm" variant="ghost" onClick={() => setDay(shiftDay(day, 1))} aria-label="Next day"><ChevronRight size={16} /></Button>
            {day !== todayISO() && <Button size="sm" variant="ghost" onClick={() => setDay(todayISO())}>Today</Button>}
          </div>
          <div className="min-w-[200px] flex-1"><Input placeholder="Find student" value={q} onChange={(e) => setQ(e.target.value)} icon={<Search size={16} />} /></div>
          <div className="flex items-center gap-1 text-xs text-muted">Export
            <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="h-8 rounded-lg border border-[var(--line)] bg-transparent px-1.5" /> to
            <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="h-8 rounded-lg border border-[var(--line)] bg-transparent px-1.5" />
          </div>
        </div>
      </Card>

      {summary && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{summary.p.state === "live" ? "Now" : "Last period"}: <b className="text-[var(--fg)]">{summary.p.subject}</b></span>
          {(["present", "late", "absent", "excused"] as Status[]).map((s) => summary.c[s] > 0 && <StatusPill key={s} status={s} />)}
          {summary.c.none > 0 && <Badge>{summary.c.none} not seen yet</Badge>}
        </div>
      )}

      <Card className="mt-3 overflow-hidden">
        {loading && !data ? <div className="space-y-2 p-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div> :
          !data || data.students.length === 0 ? <Empty icon={<CalendarCheck2 />} title="No students in this class" /> : (
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th className="sticky left-0 z-10 bg-[var(--glass-strong)] px-4 py-3 font-medium backdrop-blur">Student</th>
                    <th className="px-2 text-center font-medium">Day</th>
                    {data.periods.map((p: any) => (
                      <th key={p.id} className="px-2 py-2 text-center font-medium">
                        <div className={cx("mx-auto w-fit rounded-lg px-2 py-1", p.state === "live" && "bg-coral/10 text-coral")}>
                          <div className="flex items-center justify-center gap-1 text-[var(--fg)]">{p.state === "live" && <Radio size={11} />}{p.subject}</div>
                          <div className="tnum">{p.start}–{p.end}</div>
                        </div>
                        {p.state !== "upcoming" && <button onClick={() => bulk(p.id, "present")} className="mt-1 text-[10px] text-muted hover:text-coral">mark rest present</button>}
                      </th>
                    ))}
                    {data.periods.length === 0 && <th className="px-3 font-medium">No timetable for {fmtDate(day, { weekday: "long" })}</th>}
                  </tr>
                </thead>
                <tbody>
                  {students.map((s: any) => (
                    <tr key={s.id} className="border-b border-line last:border-0 hover:bg-line/50">
                      <td className="sticky left-0 z-10 bg-[var(--glass-strong)] px-4 py-2 backdrop-blur">
                        <button onClick={() => nav(`/students/${s.id}`)} className="flex items-center gap-2.5 text-left">
                          <Avatar name={s.name} src={s.photo} size={30} ring={s.now ? "var(--color-teal)" : undefined} />
                          <span className="min-w-0"><span className="block truncate font-medium">{s.name}</span><span className="block truncate text-[11px] text-muted">{s.now ? <span className="text-teal">Now: {s.now.split(" · ")[1]}</span> : s.reg_no}</span></span>
                        </button>
                      </td>
                      {[{ id: null as number | null, cell: s.day_status ? { status: s.day_status } : null }, ...data.periods.map((p: any) => ({ id: p.id, cell: s.cells[p.id] }))].map(({ id, cell }) => {
                        const key = `${s.id}:${id ?? "day"}`;
                        return (
                          <td key={key} className="relative px-2 py-2 text-center">
                            <button onClick={() => setMenu(menu === key ? null : key)} className="mx-auto block rounded-full transition hover:scale-105" title={cell?.first_seen ? `Seen ${cell.first_seen}${cell.source === "manual" ? " · edited" : ""}` : undefined}>
                              <AnimatePresence mode="wait"><motion.span key={cell?.status ?? "none"} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={T.fast} className="block"><StatusPill status={cell?.status} small /></motion.span></AnimatePresence>
                            </button>
                            {cell?.source === "manual" && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-coral" title="Edited by staff" />}
                            {menu === key && <CellMenu value={cell?.status ?? null} onPick={(st) => mark(s.id, id, st)} onClose={() => setMenu(null)} />}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      <p className="mt-2 text-xs text-muted">Tip: click a cell, then press P, L, A or E. A coral dot means a staff member changed it.</p>
    </div>
  );
}
