import { motion } from "motion/react";
import { Download, Flame, MapPin, Radio, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MeterRows, Ring } from "../components/charts";
import { AlertRow, CalendarHeat, DayTimeline, VisitList, kindIcon } from "../components/domain";
import { Avatar, Badge, Button, Card, CardHeader, Empty, PageHeader, Skeleton, StatusPill, T, Tabs } from "../components/ui";
import { download } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { useLive } from "../lib/live";
import { ago, cx } from "../lib/utils";

export function useChild() {
  const { me } = useAuth();
  const [child, setChild] = useState<number | null>(() => {
    const saved = Number(localStorage.getItem("child") || 0);
    return me!.role === "student" ? me!.student_id! : me!.children.find((c) => c.id === saved)?.id ?? me!.children[0]?.id ?? null;
  });
  const pick = (id: number) => { setChild(id); localStorage.setItem("child", String(id)); };
  return { child, pick, children: me!.children, isParent: me!.role === "parent" };
}

export function ChildPicker({ children, child, pick }: { children: { id: number; name: string; photo?: string | null }[]; child: number | null; pick: (id: number) => void }) {
  if (children.length < 2) return null;
  return <Tabs value={String(child)} onChange={(v) => pick(Number(v))} items={children.map((c) => ({ key: String(c.id), label: c.name.split(" ")[0] }))} />;
}

export default function StudentHome() {
  const { child, pick, children, isParent } = useChild();
  const { data: d, loading, reload } = useApi<any>(child ? `/api/dashboard/student/${child}` : null, [child]);
  const nav = useNavigate();
  useLive((e) => { if (e.student_id === child) reload(); });
  if (!child) return <Empty icon={<ShieldCheck />} title="No student linked">Ask the school admin to link your account to your child.</Empty>;
  const s = d?.student, att = d?.attendance?.summary, tl = d?.timeline;
  const name = s?.name?.split(" ")[0];
  return (
    <div>
      <PageHeader title={isParent ? (name ? `${name}'s day` : "My child") : `Hi ${name ?? ""}`}
        sub={isParent ? "Attendance and where your child has been today" : "Your attendance and today's timeline"}
        actions={<><ChildPicker children={children} child={child} pick={pick} /><Button icon={<Download size={16} />} onClick={() => download(`/api/reports/student/${child}.pdf`, `${s?.reg_no ?? "report"}.pdf`)}>PDF report</Button></>} />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card className="relative overflow-hidden p-5 lg:col-span-2">
          <div className="absolute -right-20 -top-24 size-72 rounded-full bg-teal/10 blur-3xl" />
          {loading || !s ? <Skeleton className="h-28" /> : (
            <div className="relative flex flex-wrap items-center gap-5">
              <Avatar name={s.name} src={s.photo} size={76} />
              <div className="min-w-0 flex-1">
                <div className="font-display text-2xl font-semibold tracking-tight">{s.name}</div>
                <div className="mt-0.5 text-sm text-muted">{s.reg_no} · {s.class_name ?? "No class"} {s.blood_group && `· ${s.blood_group}`}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <StatusPill status={tl?.day_status} />
                  {att?.streak > 1 && <Badge tone="coral"><Flame size={12} /> {att.streak}-day streak</Badge>}
                </div>
              </div>
              <div className="glass min-w-[220px] rounded-[18px] p-4">
                <div className="flex items-center gap-1.5 text-xs text-muted">{s.last_seen?.live ? <><Radio size={12} className="text-teal" /> Right now</> : <><MapPin size={12} /> Last seen</>}</div>
                {s.last_seen ? (
                  <motion.div key={s.last_seen.ts} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={T.base}>
                    <div className="mt-1 flex items-center gap-2 font-display text-lg font-semibold">{kindIcon(s.last_seen.kind, 16)} {s.last_seen.location.split(" · ")[1]}</div>
                    <div className="text-xs text-muted">{s.last_seen.location.split(" · ")[0]} · {ago(s.last_seen.ts)}</div>
                  </motion.div>
                ) : <div className="mt-1 text-sm text-muted">{s.consent ? "Not seen yet" : "Location tracking is off"}</div>}
              </div>
            </div>
          )}
        </Card>
        <Card className="flex items-center gap-5 p-5">
          {loading ? <Skeleton className="h-28 w-full" /> : (
            <>
              <Ring value={att?.pct ?? null} label="last 90 days" />
              <div className="min-w-0 flex-1 text-sm">
                <div className="tnum"><b>{att?.attended}</b> of {att?.total} classes</div>
                <div className="text-muted tnum">{att?.late} late</div>
                <div className={cx("mt-2 rounded-xl px-2.5 py-1.5 text-xs", att?.classes_to_recover ? "bg-absent/10 text-absent" : "bg-present/10 text-present")}>
                  {att?.classes_to_recover ? `Attend the next ${att.classes_to_recover} classes to reach ${att.required_pct}%` : `Can miss ${att?.can_miss} classes and stay above ${att?.required_pct}%`}
                </div>
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Today" sub={isParent ? "Where your child was, from the campus cameras" : "Where you were, from the campus cameras"} action={<Button size="sm" variant="ghost" onClick={() => nav("/history")}>Full history</Button>} />
          <div className="px-5 pb-5">
            {loading ? <Skeleton className="h-40" /> : (
              <>
                <DayTimeline visits={tl.visits} />
                <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Classes</p>
                    {tl.periods.length === 0 ? <p className="text-sm text-muted">No classes today.</p> : (
                      <ul className="space-y-1.5">
                        {tl.periods.map((p: any) => (
                          <li key={p.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-line">
                            <span className="w-12 text-xs tnum text-muted">{p.start}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{p.subject}</span><span className="block truncate text-[11px] text-muted">{p.location}{p.first_seen ? ` · seen ${p.first_seen}` : ""}</span></span>
                            <StatusPill status={p.status} small />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Places</p>
                    {tl.visits.length === 0 ? <p className="text-sm text-muted">Not seen on campus today.</p> : <div className="scroll-thin max-h-72 overflow-y-auto pr-1"><VisitList visits={[...tl.visits].reverse()} compact /></div>}
                  </div>
                </div>
              </>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Subjects" sub="Last 90 days" />
          <div className="px-5 pb-5">{loading ? <Skeleton className="h-48" /> : <MeterRows rows={d.attendance.subjects.map((x: any) => ({ label: x.subject, value: x.pct, sub: `${x.attended}/${x.total}` }))} threshold={att?.required_pct ?? 75} />}</div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Attendance calendar" sub="Each square is a day" />
          <div className="px-5 pb-5">{loading ? <Skeleton className="h-32" /> : <CalendarHeat days={d.attendance.days} />}</div>
        </Card>
        <Card>
          <CardHeader title="Notifications" />
          <div className="divide-y divide-[var(--line)] px-5 pb-2">
            {loading ? <Skeleton className="mb-4 h-24" /> : d.alerts.length ? d.alerts.map((a: any) => <AlertRow key={a.id} a={a} />) : <p className="pb-4 text-sm text-muted">No notifications.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
