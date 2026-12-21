import { motion } from "motion/react";
import { AlertTriangle, CalendarCheck2, ChevronRight, MapPin, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { TrendLine } from "../components/charts";
import { AlertRow, FeedList } from "../components/domain";
import { Avatar, Badge, Button, Card, CardHeader, Empty, PageHeader, Skeleton, Stat, T } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { useLive } from "../lib/live";
import { cx } from "../lib/utils";

export default function TeacherHome() {
  const { me } = useAuth();
  const { data: d, loading, reload } = useApi<any>("/api/dashboard/teacher");
  const nav = useNavigate();
  useLive((e) => { if (["sighting", "attendance", "alert"].includes(e.type)) reload(); });
  const live = d?.schedule.find((s: any) => s.state === "live");
  const next = d?.schedule.find((s: any) => s.state === "upcoming");
  return (
    <div>
      <PageHeader title={`Hi, ${me!.name.replace(/^(Dr\.|Prof\.|Ms\.|Mr\.)\s*/, "").split(" ")[0]}`} sub="Your classes and students today"
        actions={<Button variant="primary" icon={<CalendarCheck2 size={16} />} onClick={() => nav("/attendance")}>Open register</Button>} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card className="relative overflow-hidden lg:col-span-2">
          <div className="absolute -right-16 -top-16 size-56 rounded-full bg-coral/10 blur-2xl" />
          <CardHeader title={live ? "Happening now" : next ? "Up next" : "No more classes today"} sub={live ? "Attendance fills in automatically as students are recognised" : undefined} />
          <div className="px-5 pb-5">
            {loading ? <Skeleton className="h-24" /> : (live || next) ? (() => {
              const p = live || next;
              const pctDone = p.total ? Math.round((p.present / p.total) * 100) : 0;
              return (
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <div className="font-display text-3xl font-semibold tracking-tight">{p.subject}</div>
                    <div className="mt-1 flex items-center gap-2 text-sm text-muted"><span className="tnum">{p.start}–{p.end}</span> · {p.class_name} · <MapPin size={13} /> {p.location}</div>
                  </div>
                  {live && (
                    <div className="ml-auto flex items-center gap-4">
                      <div className="text-right">
                        <div className="font-display text-4xl font-semibold tnum">{p.present}<span className="text-lg text-muted">/{p.total}</span></div>
                        <div className="text-xs text-muted">in class · {p.late} late</div>
                      </div>
                      <div className="h-16 w-2 overflow-hidden rounded-full bg-line"><motion.div className="w-full rounded-full bg-present" initial={{ height: 0 }} animate={{ height: `${pctDone}%` }} transition={T.base} style={{ marginTop: `${100 - pctDone}%` }} /></div>
                    </div>
                  )}
                </div>
              );
            })() : <p className="text-sm text-muted">Enjoy the rest of your day.</p>}
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <Stat loading={loading} label="My students" value={d?.students ?? "—"} icon={<Users size={15} />} />
          <Stat loading={loading} label="On campus now" value={d?.on_campus} icon={<MapPin size={15} />} tone="teal" />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Today's timetable" />
          <div className="px-3 pb-3">
            {loading ? <Skeleton className="mx-2 h-40" /> : d.schedule.length === 0 ? <Empty icon={<CalendarCheck2 />} title="No periods today" /> : (
              <ul>
                {d.schedule.map((p: any) => (
                  <li key={p.id}>
                    <button onClick={() => nav(`/attendance?class=${p.class_id}`)} className={cx("flex w-full items-center gap-4 rounded-[14px] px-3 py-3 text-left hover:bg-line", p.state === "live" && "bg-coral/8")}>
                      <span className="w-24 shrink-0 text-sm tnum text-muted">{p.start}–{p.end}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.subject}</span><span className="block truncate text-xs text-muted">{p.class_name} · {p.location}</span></span>
                      {p.state === "live" && <Badge tone="coral"><span className="live-dot size-1.5 rounded-full bg-coral text-coral" /> Live</Badge>}
                      {p.state !== "upcoming" && <span className="w-20 text-right text-sm tnum">{p.present}/{p.total}{p.absent ? <span className="block text-[11px] text-absent">{p.absent} absent</span> : null}</span>}
                      <ChevronRight size={16} className="text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Below 75%" sub="Last 30 days" icon={<AlertTriangle size={15} />} />
          <div className="px-5 pb-4">
            {loading ? <Skeleton className="h-32" /> : d.at_risk.length === 0 ? <p className="pb-2 text-sm text-muted">Everyone is above the requirement.</p> : (
              <ul className="space-y-2">
                {d.at_risk.map((s: any) => (
                  <li key={s.id}><button onClick={() => nav(`/students/${s.id}`)} className="flex w-full items-center gap-3 rounded-xl p-1 text-left hover:bg-line">
                    <Avatar name={s.name} src={s.photo} size={32} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm">{s.name}</span><span className="text-xs text-muted">{s.reg_no}</span></span>
                    <span className="text-sm font-semibold text-absent tnum">{Math.round(s.pct)}%</span>
                  </button></li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="My classes, last 14 days" />
          <div className="px-4 pb-4">{loading ? <Skeleton className="h-44" /> : <TrendLine data={d.trend} />}</div>
        </Card>
        <Card>
          <CardHeader title="Recently seen" />
          <div className="px-5 pb-3">{loading ? <Skeleton className="h-40" /> : <FeedList items={d.feed.slice(0, 6)} onOpen={(id) => nav(`/students/${id}`)} />}</div>
        </Card>
      </div>
      {d?.alerts?.length > 0 && (
        <Card className="mt-3">
          <CardHeader title="Alerts for my students" />
          <div className="divide-y divide-[var(--line)] px-5 pb-2">{d.alerts.map((a: any) => <AlertRow key={a.id} a={a} />)}</div>
        </Card>
      )}
    </div>
  );
}
