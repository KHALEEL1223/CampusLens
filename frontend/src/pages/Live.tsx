import { AnimatePresence, motion } from "motion/react";
import { Camera, Expand, Map as MapIcon, Radio, Users, VideoOff, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CampusMap, kindIcon, type MapLoc } from "../components/domain";
import { Avatar, Badge, Button, Card, CardHeader, Empty, PageHeader, Skeleton, T, Tabs } from "../components/ui";
import { authed, DEMO } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi, useInterval } from "../lib/hooks";
import { useLive } from "../lib/live";
import type { Camera as Cam } from "../lib/types";
import { cx, KIND_LABEL } from "../lib/utils";
import { DemoFeed } from "../demo/DemoFeed";

export function CameraTile({ cam, onExpand, big }: { cam: Cam; onExpand?: () => void; big?: boolean }) {
  const online = cam.status.online;
  const isDemo = DEMO || cam.source?.startsWith("demo://");
  return (
    <div className={cx("group relative overflow-hidden rounded-[18px] bg-[#0b0d12]", big ? "aspect-video" : "aspect-video")}>
      {isDemo ? <DemoFeed seed={cam.id} label={cam.location} /> : online ? (
        <img src={authed(`/api/cameras/${cam.id}/stream`)} className="h-full w-full object-cover" alt={cam.name} />
      ) : (
        <div className="grid h-full place-items-center text-center text-white/50"><div><VideoOff className="mx-auto mb-2" size={22} /><p className="text-xs">{cam.status.error || "Offline"}</p></div></div>
      )}
      <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-3 py-2 text-[11px] text-white">
        <span className={cx("size-1.5 rounded-full", online || isDemo ? "bg-teal" : "bg-white/40")} />
        <span className="truncate font-medium">{cam.name}</span>
        <span className="ml-auto truncate text-white/60">{cam.location}</span>
      </div>
      {!!cam.status.known_now?.length && (
        <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
          {cam.status.known_now.slice(0, 4).map((k) => <span key={k.student_id} className="rounded-md bg-teal px-1.5 py-0.5 text-[10px] font-semibold text-[#0b0d12]">{k.name.split(" ")[0]} {Math.round(k.confidence * 100)}%</span>)}
        </div>
      )}
      {onExpand && <button onClick={onExpand} className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-lg bg-black/50 text-white opacity-0 transition group-hover:opacity-100" aria-label="Expand"><Expand size={14} /></button>}
    </div>
  );
}

export default function Live() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { data, loading, reload } = useApi<{ floors: string[]; locations: MapLoc[]; total: number }>("/api/live/map");
  const canCams = me!.role === "admin" || me!.role === "teacher";
  const { data: cams, reload: reloadCams } = useApi<Cam[]>(canCams ? "/api/cameras" : null);
  const [floor, setFloor] = useState("");
  const [sel, setSel] = useState<number | null>(params.get("loc") ? Number(params.get("loc")) : null);
  const [view, setView] = useState<"map" | "wall">("map");
  const [big, setBig] = useState<Cam | null>(null);
  const [flash, setFlash] = useState<{ name: string; location: string; id: number } | null>(null);

  useEffect(() => {
    if (!data) return;
    if (!floor) {
      const s = data.locations.find((l) => l.id === sel);
      setFloor(s?.floor ?? data.floors[0]);
    }
  }, [data]);
  useInterval(() => { reload(); reloadCams(); }, 8000);
  useLive((e) => {
    if (e.type === "sighting") {
      reload();
      setFlash({ name: e.name, location: e.location, id: Date.now() });
    }
  });
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 3500); return () => clearTimeout(t); }, [flash]);

  const selected = useMemo(() => data?.locations.find((l) => l.id === sel), [data, sel]);
  const byFloor = useMemo(() => {
    const m: Record<string, number> = {};
    data?.locations.forEach((l) => (m[l.floor] = (m[l.floor] || 0) + l.count));
    return m;
  }, [data]);

  return (
    <div>
      <PageHeader title="Live campus" sub={data ? `${data.total} people recognised in the last 10 minutes` : "Loading…"}
        actions={canCams && <Tabs value={view} onChange={setView} items={[{ key: "map", label: <span className="flex items-center gap-1.5"><MapIcon size={14} />Map</span> }, { key: "wall", label: <span className="flex items-center gap-1.5"><Camera size={14} />Camera wall</span> }]} />} />

      <AnimatePresence>
        {flash && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={T.base}
            className="glass-strong fixed left-1/2 top-20 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm">
            <Radio size={14} className="text-teal" /><b>{flash.name}</b><span className="text-muted">seen at {flash.location}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {view === "map" ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_340px]">
          <Card className="p-4">
            {loading || !data ? <Skeleton className="aspect-[5/3]" /> : (
              <CampusMap floors={data.floors} locations={data.locations} floor={floor} setFloor={setFloor} selected={sel} onSelect={setSel} />
            )}
            {data && <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">{data.floors.map((f) => <span key={f} className="rounded-full bg-line px-2.5 py-1">{f}: <b className="text-[var(--fg)] tnum">{byFloor[f] || 0}</b></span>)}</div>}
          </Card>
          <Card className="min-h-[300px]">
            {!selected ? (
              <Empty icon={<MapIcon />} title="Pick a room">Click any room on the map to see who is inside and its cameras.</Empty>
            ) : (
              <motion.div key={selected.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={T.base}>
                <CardHeader title={selected.name} sub={`${selected.floor} · ${KIND_LABEL[selected.kind]}`} icon={kindIcon(selected.kind, 15)}
                  action={<button onClick={() => setSel(null)} className="grid size-8 place-items-center rounded-lg hover:bg-line"><X size={15} /></button>} />
                <div className="px-5 pb-5">
                  <div className="mb-3 flex gap-2">
                    <Badge tone="teal"><Users size={12} /> {selected.count} inside</Badge>
                    {selected.capacity > 0 && <Badge>Capacity {selected.capacity}</Badge>}
                    {selected.kind === "restricted" && <Badge tone="danger">Restricted</Badge>}
                  </div>
                  {canCams && selected.cameras.length > 0 && cams && (
                    <div className="mb-4 space-y-2">
                      {cams.filter((c) => c.location_id === selected.id).map((c) => <CameraTile key={c.id} cam={c} onExpand={() => setBig(c)} />)}
                    </div>
                  )}
                  {selected.people.length === 0 ? <p className="text-sm text-muted">Nobody recognised here right now.</p> : (
                    <ul className="space-y-1">
                      {selected.people.map((p) => (
                        <li key={p.id}>
                          <button onClick={() => me!.role !== "student" && me!.role !== "parent" && nav(`/students/${p.id}`)} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-line">
                            <Avatar name={p.name} src={p.photo} size={32} />
                            <span className="flex-1 truncate text-sm">{p.name}</span>
                            <span className="text-xs text-muted tnum">since {p.since}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </motion.div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {!cams ? [0, 1, 2].map((i) => <Skeleton key={i} className="aspect-video" />) : cams.filter((c) => c.enabled).map((c) => (
            <motion.div key={c.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}><CameraTile cam={c} onExpand={() => setBig(c)} /></motion.div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {big && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setBig(null)}>
            <motion.div initial={{ scale: 0.96 }} animate={{ scale: 1 }} className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
              <CameraTile cam={big} big />
              <div className="mt-3 flex items-center justify-between text-sm text-white/80">
                <span>{big.name} · {big.location} {big.status.resolution && `· ${big.status.resolution}`} {big.status.proc_ms ? `· ${big.status.proc_ms} ms/scan` : ""}</span>
                <Button size="sm" onClick={() => setBig(null)}>Close</Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
