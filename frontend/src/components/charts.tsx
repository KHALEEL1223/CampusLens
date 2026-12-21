import { useMemo, useRef, useState } from "react";
import { fmtDate } from "../lib/utils";

/** Single-series line (attendance % over days) with crosshair tooltip. */
export function TrendLine({ data, height = 180, color = "var(--color-coral)", suffix = "%", yMin = 50 }: { data: { day: string; pct: number | null }[]; height?: number; color?: string; suffix?: string; yMin?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = height, pl = 34, pr = 12, pt = 12, pb = 24;
  const vals = data.map((d) => d.pct).filter((v): v is number => v !== null);
  const lo = Math.min(yMin, Math.floor((Math.min(...vals, 100) - 5) / 10) * 10);
  const x = (i: number) => pl + (i * (W - pl - pr)) / Math.max(1, data.length - 1);
  const y = (v: number) => pt + (1 - (v - lo) / (100 - lo)) * (H - pt - pb);
  const segs = useMemo(() => {
    const out: string[] = [];
    let cur = "";
    data.forEach((d, i) => {
      if (d.pct === null) { if (cur) out.push(cur); cur = ""; return; }
      cur += `${cur ? "L" : "M"}${x(i).toFixed(1)},${y(d.pct).toFixed(1)}`;
    });
    if (cur) out.push(cur);
    return out;
  }, [data, lo]);
  const area = segs.map((s) => {
    const pts = s.slice(1).split("L").map((p) => p.split(",").map(Number));
    return `${s}L${pts[pts.length - 1][0]},${H - pb}L${pts[0][0]},${H - pb}Z`;
  });
  const ticks = [lo, Math.round((lo + 100) / 2), 100];
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - pl) / (W - pl - pr)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" style={{ height }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Attendance trend">
        <defs>
          <linearGradient id="tl-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.22" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" /><text x={pl - 8} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--muted)" className="tnum">{t}{suffix}</text></g>
        ))}
        {data.map((d, i) => (i % Math.ceil(data.length / 7) === 0 || i === data.length - 1) && (
          <text key={d.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{fmtDate(d.day)}</text>
        ))}
        {area.map((a, i) => <path key={i} d={a} fill="url(#tl-fill)" />)}
        {segs.map((s, i) => <path key={i} d={s} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
        {h && h.pct !== null && (
          <g>
            <line x1={x(hover!)} x2={x(hover!)} y1={pt} y2={H - pb} stroke="var(--muted)" strokeOpacity="0.35" strokeDasharray="3 3" />
            <circle cx={x(hover!)} cy={y(h.pct)} r="5" fill={color} stroke="var(--bg)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && (
        <div className="glass-strong pointer-events-none absolute -top-2 rounded-xl px-2.5 py-1.5 text-xs" style={{ left: `calc(${(x(hover!) / W) * 100}% - 44px)` }}>
          <div className="text-muted">{fmtDate(h.day, { weekday: "short", day: "numeric", month: "short" })}</div>
          <div className="font-semibold tnum">{h.pct === null ? "No classes" : `${h.pct}${suffix}`}</div>
        </div>
      )}
    </div>
  );
}

/** Vertical bars for a single measure (e.g. arrivals per hour). */
export function Bars({ data, height = 150, color = "var(--color-teal)", unit = "" }: { data: { label: string; value: number }[]; height?: number; color?: string; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="relative">
      <div className="flex items-end gap-[2px]" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label} className="group relative flex h-full flex-1 cursor-default items-end" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <div className="w-full rounded-t-[4px] transition-opacity duration-150" style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }} />
            {hover === i && (
              <div className="glass-strong pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg px-2 py-1 text-xs">
                <span className="text-muted">{d.label}</span> <b className="tnum">{d.value}{unit}</b>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px] text-[10px] text-muted">
        {data.map((d, i) => <span key={d.label} className="flex-1 text-center">{i % 2 === 0 ? d.label : ""}</span>)}
      </div>
    </div>
  );
}

/** Horizontal meter rows, value as % of a target (class-wise / subject-wise). */
export function MeterRows({ rows, threshold = 75 }: { rows: { label: string; value: number | null; sub?: string }[]; threshold?: number }) {
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const low = r.value !== null && r.value < threshold;
        return (
          <div key={r.label}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate">{r.label}</span>
              <span className="shrink-0 tnum font-medium" style={{ color: low ? "var(--color-absent)" : undefined }}>{r.value === null ? "—" : `${Math.round(r.value)}%`}{r.sub && <span className="ml-1.5 text-xs font-normal text-muted">{r.sub}</span>}</span>
            </div>
            <div className="relative h-2 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${r.value ?? 0}%`, background: low ? "var(--color-absent)" : "var(--color-present)" }} />
              <span className="absolute top-0 h-full w-px bg-[var(--fg)]/30" style={{ left: `${threshold}%` }} title={`${threshold}% required`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Ring gauge for a single headline percentage. */
export function Ring({ value, size = 120, label }: { value: number | null; size?: number; label?: string }) {
  const r = size / 2 - 8, c = 2 * Math.PI * r, v = value ?? 0;
  const color = v >= 75 ? "var(--color-present)" : v >= 65 ? "var(--color-late)" : "var(--color-absent)";
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth="9" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset 700ms cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="absolute text-center">
        <div className="font-display text-2xl font-semibold tnum">{value === null ? "—" : `${Math.round(v)}%`}</div>
        {label && <div className="text-[11px] text-muted">{label}</div>}
      </div>
    </div>
  );
}
