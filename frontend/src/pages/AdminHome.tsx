import { Activity, AlertTriangle, Camera, ChevronRight, Clock, Radio, ScanFace, UserCheck, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Bars, MeterRows, TrendLine } from "../components/charts";
import { AlertRow, FeedList, kindIcon } from "../components/domain";
import { Button, Card, CardHeader, Empty, PageHeader, Skeleton, Stat } from "../components/ui";
import { useApi } from "../lib/hooks";
import { useLive } from "../lib/live";
import { useAuth } from "../lib/auth";
import { pct } from "../lib/utils";

export default function AdminHome() {
  const { data: d, loading, reload, setData } = useApi<any>("/api/dashboard/admin");
  const { me } = useAuth();
  const nav = useNavigate();
  useLive((e) => {
    if (e.type === "sighting" && d) {
      setData({ ...d, feed: [{ id: Date.now(), student_id: e.student_id, name: e.name, location: e.location, ts: e.ts, confidence: e.confidence, face_px: e.face_px, snapshot: e.snapshot }, ...d.feed].slice(0, 15) });
    }
    if (e.type === "alert" || e.type === "attendance") reload();
  });
  const k = d?.kpis;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <div>
      <PageHeader title={`${greet}, ${me!.name.split(" ")[0]}`} sub={new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
        actions={<><Button icon={<Radio size={16} />} onClick={() => nav("/live")}>Live campus</Button><Button variant="primary" icon={<ScanFace size={16} />} onClick={() => nav("/enroll")}>Enrol student</Button></>} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat loading={loading} label="Present today" value={k ? `${k.present_today}` : ""} sub={k && <>of {k.students} students · <b className="text-[var(--fg)]">{pct(k.pct_today)}</b>{k.late_today ? ` · ${k.late_today} late` : ""}</>} icon={<UserCheck size={15} />} tone="coral" />
        <Stat loading={loading} label="On campus now" value={k?.on_campus} sub="seen by a camera in the last 10 min" icon={<Activity size={15} />} tone="teal" />
        <Stat loading={loading} label="Cameras online" value={k ? `${k.cameras_online}/${k.cameras}` : ""} sub={<button className="hover:underline" onClick={() => nav("/cameras")}>Manage cameras</button>} icon={<Camera size={15} />} />
        <Stat loading={loading} label="Open alerts today" value={k?.alerts_open} sub={`${k?.enrolled ?? 0} students have face data`} icon={<AlertTriangle size={15} />} />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Attendance, last 14 days" sub="Share of class periods attended" />
          <div className="px-4 pb-4">{loading ? <Skeleton className="h-[180px]" /> : <TrendLine data={d.trend} />}</div>
        </Card>
        <Card>
          <CardHeader title="Arrivals today" sub="First time each student was seen" icon={<Clock size={15} />} />
          <div className="px-5 pb-5">{loading ? <Skeleton className="h-[150px]" /> : <Bars data={d.arrivals.map((a: any) => ({ label: `${a.hour}:00`, value: a.count }))} unit=" students" />}</div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader title="Live recognitions" sub="Newest first, updates as cameras see people" action={<span className="live-dot mt-2 size-2 rounded-full bg-teal text-teal" />} />
          <div className="px-5 pb-3">
            {loading ? <div className="space-y-3 pb-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div> :
              d.feed.length ? <FeedList items={d.feed.slice(0, 8)} onOpen={(id) => nav(`/students/${id}`)} /> :
                <Empty icon={<ScanFace />} title="No recognitions yet">Add a camera and enrol students to start.</Empty>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Where people are now" sub="Rooms by headcount" action={<Button size="sm" variant="ghost" onClick={() => nav("/live")}>Map <ChevronRight size={14} /></Button>} />
          <div className="px-5 pb-4">
            {loading ? <Skeleton className="h-40" /> : d.occupancy.length === 0 ? <Empty icon={<Users />} title="Nobody seen in the last 10 minutes" /> : (
              <ul className="space-y-2.5">
                {d.occupancy.slice(0, 7).map((o: any) => (
                  <li key={o.location_id} className="flex items-center gap-3">
                    <span className="grid size-8 place-items-center rounded-lg bg-line text-muted">{kindIcon(o.kind)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{o.location}</span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-teal" style={{ width: `${Math.min(100, (o.count / Math.max(o.capacity || o.count, 1)) * 100)}%` }} /></span>
                    </span>
                    <span className="w-10 text-right font-medium tnum">{o.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Classes today" sub="Day attendance by class" />
          <div className="px-5 pb-5">{loading ? <Skeleton className="h-40" /> : d.classes.length ? <MeterRows rows={d.classes.map((c: any) => ({ label: c.name, value: c.pct, sub: `${c.present}/${c.total}` }))} /> : <p className="text-sm text-muted">No classes yet.</p>}</div>
        </Card>
      </div>

      <Card className="mt-3">
        <CardHeader title="Needs attention" sub="Open alerts" action={<Button size="sm" variant="ghost" onClick={() => nav("/alerts")}>All alerts <ChevronRight size={14} /></Button>} />
        <div className="divide-y divide-[var(--line)] px-5 pb-2">
          {loading ? <Skeleton className="mb-4 h-24" /> : d.alerts.length ? d.alerts.map((a: any) => <AlertRow key={a.id} a={a} />) : <Empty icon={<AlertTriangle />} title="Nothing needs attention" />}
        </div>
      </Card>
    </div>
  );
}
