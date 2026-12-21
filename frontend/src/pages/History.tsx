import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { useState } from "react";
import { DayTimeline, VisitList } from "../components/domain";
import { Button, Card, CardHeader, Empty, Input, PageHeader, Select, Skeleton } from "../components/ui";
import { useApi } from "../lib/hooks";
import { fmtDate, shiftDay, todayISO } from "../lib/utils";
import { ChildPicker, useChild } from "./StudentHome";

/** Location history for one student: a day view + filterable list + favourite places. */
export function HistoryPanel({ sid }: { sid: number }) {
  const [day, setDay] = useState(todayISO());
  const [loc, setLoc] = useState("");
  const [page, setPage] = useState(1);
  const { data: tl, loading } = useApi<any>(`/api/students/${sid}/timeline?day=${day}`, [sid, day]);
  const { data: list, loading: l2 } = useApi<any>(`/api/students/${sid}/visits?page=${page}&size=25${loc ? `&location_id=${loc}` : ""}`, [sid, page, loc]);
  const { data: locs } = useApi<any[]>("/api/locations");
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader title={fmtDate(day, { weekday: "long", day: "numeric", month: "long" })} sub="Day timeline"
          action={<div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day"><ChevronLeft size={16} /></Button>
            <input type="date" value={day} max={todayISO()} onChange={(e) => setDay(e.target.value)} className="h-8 rounded-[10px] border border-[var(--line)] bg-[var(--glass-strong)] px-2 text-sm" />
            <Button size="sm" variant="ghost" disabled={day >= todayISO()} onClick={() => setDay(shiftDay(day, 1))} aria-label="Next day"><ChevronRight size={16} /></Button>
          </div>} />
        <div className="px-5 pb-5">
          {loading ? <Skeleton className="h-48" /> : (
            <>
              <DayTimeline visits={tl.visits} />
              <div className="mt-4">{tl.visits.length ? <VisitList visits={tl.visits} /> : <Empty icon={<MapPin />} title="No sightings on this day" />}</div>
            </>
          )}
        </div>
      </Card>
      <div className="space-y-3">
        <Card>
          <CardHeader title="Most time spent" sub="All recorded history" />
          <div className="px-5 pb-4">
            {l2 && !list ? <Skeleton className="h-32" /> : (
              <ul className="space-y-2.5">
                {list?.places.map((p: any) => (
                  <li key={p.location}>
                    <div className="flex justify-between text-sm"><span className="truncate">{p.location}</span><span className="text-muted tnum">{p.hours} h</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-coral" style={{ width: `${(p.hours / (list.places[0]?.hours || 1)) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="All visits" sub={list ? `${list.total} records` : ""} />
          <div className="px-5 pb-4">
            <Select value={loc} onChange={(e) => { setLoc(e.target.value); setPage(1); }}>
              <option value="">Every place</option>
              {locs?.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </Select>
            <ul className="scroll-thin mt-3 max-h-[420px] divide-y divide-[var(--line)] overflow-y-auto">
              {list?.items.map((v: any) => (
                <li key={v.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate">{v.location}</span><span className="text-xs text-muted tnum">{fmtDate(v.from, { day: "numeric", month: "short" })} · {new Date(v.from).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></span>
                  <span className="shrink-0 text-xs text-muted tnum">{v.minutes} min</span>
                </li>
              ))}
            </ul>
            {list && list.total > 25 && (
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <Button size="sm" variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button>
                <span>Page {page} of {Math.ceil(list.total / 25)}</span>
                <Button size="sm" variant="ghost" disabled={page * 25 >= list.total} onClick={() => setPage(page + 1)}>Older</Button>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function History() {
  const { child, pick, children, isParent } = useChild();
  if (!child) return <Empty icon={<MapPin />} title="No student linked" />;
  return (
    <div>
      <PageHeader title="Location history" sub={isParent ? "Every place the campus cameras recognised your child" : "Every place the campus cameras recognised you"} actions={<ChildPicker children={children} child={child} pick={pick} />} />
      <HistoryPanel sid={child} />
    </div>
  );
}
