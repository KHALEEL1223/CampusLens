import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, BookOpen, Camera as CamIcon, DoorOpen, Footprints, Lock, MapPin, ScanFace, ShieldAlert, Utensils, UserX, Video, WifiOff } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { authed } from "../lib/api";
import type { Alert, FeedItem, Visit } from "../lib/types";
import { ago, cx, fmtTime, KIND_LABEL } from "../lib/utils";
import { Avatar, Badge, Button, T, Tabs } from "./ui";

export const kindIcon = (k?: string | null, size = 14): ReactNode => {
  switch (k) {
    case "gate": return <DoorOpen size={size} />;
    case "library": return <BookOpen size={size} />;
    case "canteen": return <Utensils size={size} />;
    case "restricted": return <Lock size={size} />;
    case "corridor": return <Footprints size={size} />;
    default: return <MapPin size={size} />;
  }
};

const KIND_FILL: Record<string, string> = {
  classroom: "hsl(14 100% 62%)", lab: "hsl(36 90% 52%)", corridor: "hsl(220 10% 60%)", gate: "hsl(168 76% 40%)",
  library: "hsl(200 70% 50%)", canteen: "hsl(96 50% 45%)", office: "hsl(220 10% 55%)", restricted: "hsl(355 78% 58%)", ground: "hsl(140 45% 45%)",
};

export interface MapLoc { id: number; name: string; floor: string; kind: string; label: string; capacity: number; map: { x: number; y: number; w: number; h: number }; people: { id: number; name: string; photo?: string | null; since: string }[]; count: number; cameras: { id: number; name: string; online: boolean }[] }

/** Floor-plan style campus map: rooms glow with how many recognised people are inside right now. */
export function CampusMap({ floors, locations, selected, onSelect, floor, setFloor }: { floors: string[]; locations: MapLoc[]; selected?: number | null; onSelect?: (id: number) => void; floor: string; setFloor: (f: string) => void }) {
  const locs = locations.filter((l) => l.floor === floor);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={floor} onChange={setFloor} items={floors.map((f) => ({ key: f, label: f }))} />
        <div className="flex flex-wrap gap-3 text-[11px] text-muted">
          {["classroom", "lab", "gate", "restricted"].map((k) => (
            <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: KIND_FILL[k] }} />{KIND_LABEL[k]}</span>
          ))}
        </div>
      </div>
      <div className="relative overflow-hidden rounded-[18px] border border-line bg-[var(--glass-strong)]">
        <svg viewBox="0 0 1000 600" className="block w-full" role="img" aria-label={`Map of ${floor}`}>
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--chart-grid)" /></pattern>
            <pattern id="hatch" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="8" stroke="hsl(355 78% 58%)" strokeOpacity="0.35" strokeWidth="3" /></pattern>
          </defs>
          <rect width="1000" height="600" fill="url(#grid)" />
          <AnimatePresence mode="popLayout">
            {locs.map((l) => {
              const fill = KIND_FILL[l.kind] ?? KIND_FILL.office;
              const occ = l.capacity ? Math.min(1, l.count / Math.max(1, l.capacity)) : l.count ? 0.5 : 0;
              const sel = selected === l.id, hov = hover === l.id;
              return (
                <motion.g key={l.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={T.base}
                  onClick={() => onSelect?.(l.id)} onPointerEnter={() => setHover(l.id)} onPointerLeave={() => setHover(null)} className="cursor-pointer">
                  <rect x={l.map.x} y={l.map.y} width={l.map.w} height={l.map.h} rx="16"
                    fill={fill} fillOpacity={0.08 + occ * 0.45} stroke={fill} strokeOpacity={sel || hov ? 0.95 : 0.45} strokeWidth={sel ? 3 : 1.5} />
                  {l.kind === "restricted" && <rect x={l.map.x} y={l.map.y} width={l.map.w} height={l.map.h} rx="16" fill="url(#hatch)" />}
                  <text x={l.map.x + 14} y={l.map.y + 28} fontSize="19" fontWeight="600" fill="var(--fg)" className="font-display">{l.name}</text>
                  <text x={l.map.x + 14} y={l.map.y + 49} fontSize="14" fill="var(--muted)">{KIND_LABEL[l.kind]}{l.cameras.length ? ` · ${l.cameras.length} cam` : ""}</text>
                  {l.count > 0 && (
                    <g>
                      <rect x={l.map.x + l.map.w - 58} y={l.map.y + 12} width="46" height="28" rx="14" fill={fill} />
                      <text x={l.map.x + l.map.w - 35} y={l.map.y + 31} fontSize="16" fontWeight="700" textAnchor="middle" fill="#fff" className="tnum">{l.count}</text>
                    </g>
                  )}
                  {l.people.slice(0, Math.floor((l.map.w - 28) / 22)).map((p, i) => (
                    l.map.h > 90 && <g key={p.id}>
                      <circle cx={l.map.x + 24 + i * 22} cy={l.map.y + l.map.h - 22} r="11" fill={fill} fillOpacity="0.9" stroke="var(--bg)" strokeWidth="2" />
                      <text x={l.map.x + 24 + i * 22} y={l.map.y + l.map.h - 18.5} fontSize="9" textAnchor="middle" fill="#fff" fontWeight="700">{p.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</text>
                    </g>
                  ))}
                  {l.cameras.some((c) => !c.online) && l.cameras.every((c) => !c.online) && l.cameras.length > 0 && (
                    <circle cx={l.map.x + l.map.w - 14} cy={l.map.y + l.map.h - 14} r="4" fill="var(--muted)" />
                  )}
                </motion.g>
              );
            })}
          </AnimatePresence>
        </svg>
      </div>
    </div>
  );
}

/** Visual day timeline: where a student was, hour by hour. */
export function DayTimeline({ visits, start = 8, end = 17 }: { visits: Visit[]; start?: number; end?: number }) {
  const span = (end - start) * 60;
  const pos = (iso: string) => { const d = new Date(iso); return Math.max(0, Math.min(100, ((d.getHours() - start) * 60 + d.getMinutes()) / span * 100)); };
  const [hover, setHover] = useState<Visit | null>(null);
  return (
    <div>
      <div className="relative h-12 overflow-hidden rounded-[12px] bg-line">
        {visits.map((v) => {
          const l = pos(v.from), r = pos(v.to);
          return (
            <button key={v.id} onPointerEnter={() => setHover(v)} onPointerLeave={() => setHover(null)}
              className="absolute top-1.5 bottom-1.5 rounded-[7px] transition-[filter] hover:brightness-110"
              style={{ left: `${l}%`, width: `max(4px, ${r - l}%)`, background: KIND_FILL[v.kind] ?? KIND_FILL.office }} aria-label={`${v.location} ${fmtTime(v.from)}`} />
          );
        })}
        {(() => { const n = new Date(); const p = ((n.getHours() - start) * 60 + n.getMinutes()) / span * 100; return p > 0 && p < 100 ? <span className="absolute inset-y-0 w-px bg-coral" style={{ left: `${p}%` }} /> : null; })()}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted tnum">
        {Array.from({ length: end - start + 1 }, (_, i) => <span key={i}>{String(start + i).padStart(2, "0")}</span>)}
      </div>
      <div className="mt-1 h-5 text-xs">
        {hover ? <span><b>{hover.location}</b> <span className="text-muted">{fmtTime(hover.from)}–{fmtTime(hover.to)} · {hover.minutes} min</span></span> : <span className="text-muted">Hover a block to see the place and time.</span>}
      </div>
    </div>
  );
}

export function VisitList({ visits, compact }: { visits: Visit[]; compact?: boolean }) {
  return (
    <ol className="relative ml-3 border-l border-dashed border-[var(--line)]">
      {visits.map((v, i) => (
        <motion.li key={v.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ ...T.base, delay: Math.min(i, 12) * 0.025 }} className="relative pb-4 pl-6 last:pb-0">
          <span className="absolute -left-[13px] top-0 grid size-6 place-items-center rounded-full text-white ring-4 ring-[var(--bg)]" style={{ background: KIND_FILL[v.kind] ?? KIND_FILL.office }}>{kindIcon(v.kind, 12)}</span>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{v.location}</p>
              <p className="text-xs text-muted tnum">{fmtTime(v.from)} – {fmtTime(v.to)} · {v.minutes} min{!compact && ` · seen ${v.sightings}×`}</p>
            </div>
            {v.snapshot ? <img src={authed(v.snapshot)} className="size-10 shrink-0 rounded-[10px] object-cover" alt="" /> :
              <span className="shrink-0 text-[11px] text-muted tnum">{Math.round(v.confidence * 100)}%</span>}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

/** GitHub-style calendar of attendance days. */
export function CalendarHeat({ days, weeks = 13 }: { days: Record<string, { day: string | null; p: number; a: number }>; weeks?: number }) {
  const end = new Date();
  const startD = new Date(end);
  startD.setDate(end.getDate() - weeks * 7 + 1 - ((end.getDay() + 6) % 7 === 6 ? 0 : 0));
  while ((startD.getDay() + 6) % 7 !== 0) startD.setDate(startD.getDate() - 1);
  const cells: { iso: string; v: { p: number; a: number } | undefined; future: boolean }[] = [];
  for (let d = new Date(startD); d <= end || cells.length % 7; d.setDate(d.getDate() + 1)) {
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    cells.push({ iso, v: days[iso], future: d > end });
  }
  const color = (c: (typeof cells)[number]) => {
    if (c.future || !c.v || c.v.p + c.v.a === 0) return "var(--line)";
    const r = c.v.p / (c.v.p + c.v.a);
    return r >= 0.99 ? "var(--color-present)" : r >= 0.5 ? "color-mix(in srgb, var(--color-present) 55%, var(--color-late))" : r > 0 ? "var(--color-late)" : "var(--color-absent)";
  };
  const cols = Math.ceil(cells.length / 7);
  return (
    <div>
      <div className="grid grid-flow-col gap-[3px]" style={{ gridTemplateRows: "repeat(7, minmax(0,1fr))", gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
        {cells.map((c) => (
          <span key={c.iso} title={`${c.iso}${c.v ? ` · ${c.v.p} attended, ${c.v.a} missed` : ""}`} className="aspect-square rounded-[3px]" style={{ background: color(c) }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <span className="flex items-center gap-1"><i className="size-2.5 rounded-[3px] bg-present" /> Full day</span>
        <span className="flex items-center gap-1"><i className="size-2.5 rounded-[3px] bg-late" /> Partly missed</span>
        <span className="flex items-center gap-1"><i className="size-2.5 rounded-[3px] bg-absent" /> Absent</span>
        <span className="flex items-center gap-1"><i className="size-2.5 rounded-[3px] bg-line" /> No classes</span>
      </div>
    </div>
  );
}

const ALERT_ICON: Record<string, ReactNode> = {
  unknown_face: <UserX size={16} />, restricted: <Lock size={16} />, left_campus: <DoorOpen size={16} />, absent: <AlertTriangle size={16} />,
  spoof: <ScanFace size={16} />, low_attendance: <AlertTriangle size={16} />, camera_offline: <WifiOff size={16} />,
};
export function AlertRow({ a, onResolve, canResolve }: { a: Alert; onResolve?: () => void; canResolve?: boolean }) {
  const tone = a.severity === "critical" ? "text-absent bg-absent/12" : a.severity === "warn" ? "text-late bg-late/12" : "text-teal bg-teal/12";
  return (
    <div className={cx("flex items-start gap-3 py-3", a.resolved && "opacity-55")}>
      <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl", tone)}>{ALERT_ICON[a.kind] ?? <ShieldAlert size={16} />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium">{a.title}</p>
          {!a.read && <span className="size-1.5 shrink-0 rounded-full bg-coral" />}
        </div>
        <p className="text-xs text-muted">{a.message}</p>
        <p className="mt-0.5 text-[11px] text-muted">{ago(a.ts)}{a.location ? ` · ${a.location}` : ""}</p>
      </div>
      {a.snapshot && <img src={authed(a.snapshot)} className="size-12 shrink-0 rounded-[12px] object-cover" alt="" />}
      {canResolve && onResolve && (
        <Button size="sm" variant="ghost" onClick={onResolve}>{a.resolved ? "Reopen" : "Resolve"}</Button>
      )}
    </div>
  );
}

export function FeedList({ items, onOpen }: { items: FeedItem[]; onOpen?: (id: number) => void }) {
  return (
    <ul className="divide-y divide-[var(--line)]">
      <AnimatePresence initial={false}>
        {items.map((f) => (
          <motion.li key={f.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0 }} transition={T.base}>
            <button onClick={() => onOpen?.(f.student_id)} className="flex w-full items-center gap-3 py-2.5 text-left">
              {f.snapshot ? <img src={authed(f.snapshot)} className="size-9 rounded-[30%] object-cover" alt="" /> : <Avatar name={f.name} src={f.photo} size={36} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{f.name}</span>
                <span className="block truncate text-xs text-muted">{f.location}</span>
              </span>
              <span className="text-right">
                <span className="block text-xs tnum">{fmtTime(f.ts)}</span>
                <span className="block text-[11px] text-muted tnum" title="Face size in pixels">{Math.round(f.confidence * 100)}% · {f.face_px}px</span>
              </span>
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

/** Webcam capture for enrolment (several angles). */
export function WebcamCapture({ onCapture, count }: { onCapture: (dataUrl: string) => void; count: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices?.getUserMedia({ video: { width: 1280, height: 720, facingMode: "user" } })
      .then((s) => { stream = s; if (video.current) video.current.srcObject = s; })
      .catch(() => setErr("Camera not available. Allow camera access, or upload photos instead."));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);
  const snap = () => {
    const v = video.current!;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    onCapture(c.toDataURL("image/jpeg", 0.9));
    setFlash(true); setTimeout(() => setFlash(false), 180);
  };
  const tips = ["Look straight", "Turn slightly left", "Turn slightly right", "Chin up a little", "Chin down a little"];
  if (err) return <div className="grid aspect-video place-items-center rounded-[18px] bg-line p-6 text-center text-sm text-muted"><Video className="mx-auto mb-2" />{err}</div>;
  return (
    <div className="relative overflow-hidden rounded-[18px] bg-black">
      <video ref={video} autoPlay playsInline muted className="aspect-video w-full -scale-x-100 object-cover" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="h-[62%] aspect-[3/4] rounded-[45%] border-2 border-dashed border-white/70" />
      </div>
      <div className="scan-line" />
      {flash && <div className="absolute inset-0 bg-white/70" />}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
        <Badge className="bg-white/15 text-white">{tips[count % tips.length]}</Badge>
        <Button variant="primary" size="sm" icon={<CamIcon size={15} />} onClick={snap}>Capture ({count})</Button>
      </div>
    </div>
  );
}
