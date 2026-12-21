import { AnimatePresence, motion } from "motion/react";
import { Camera, CornerDownLeft, MapPin, Moon, Search, User } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useDebounced } from "../lib/hooks";
import { cx } from "../lib/utils";
import { Avatar, Kbd, T } from "./ui";

type Row = { id: string; label: string; sub?: string; icon: ReactNode; run: () => void; group: string };

export function CommandPalette({ open, onClose, nav, toggleTheme }: { open: boolean; onClose: () => void; nav: { to: string; label: string; icon: ReactNode }[]; toggleTheme: () => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<any>({ students: [], locations: [], cameras: [] });
  const [idx, setIdx] = useState(0);
  const dq = useDebounced(q, 160);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  useEffect(() => {
    if (!dq.trim()) { setRes({ students: [], locations: [], cameras: [] }); return; }
    api(`/api/search?q=${encodeURIComponent(dq)}`).then(setRes).catch(() => {});
  }, [dq]);

  const go = (to: string) => { onClose(); navigate(to); };
  const rows: Row[] = useMemo(() => {
    const ql = q.toLowerCase();
    const out: Row[] = [];
    res.students.forEach((s: any) => out.push({ id: `s${s.id}`, group: "Students", label: s.name, sub: `${s.reg_no}${s.class_name ? " · " + s.class_name : ""}`, icon: <Avatar name={s.name} src={s.photo} size={26} />, run: () => go(`/students/${s.id}`) }));
    res.locations.forEach((l: any) => out.push({ id: `l${l.id}`, group: "Places", label: l.label, icon: <MapPin size={16} />, run: () => go(`/live?loc=${l.id}`) }));
    res.cameras.forEach((c: any) => out.push({ id: `c${c.id}`, group: "Cameras", label: c.name, sub: c.location, icon: <Camera size={16} />, run: () => go(`/cameras?cam=${c.id}`) }));
    nav.filter((n) => !ql || n.label.toLowerCase().includes(ql)).forEach((n) => out.push({ id: n.to, group: "Go to", label: n.label, icon: n.icon, run: () => go(n.to) }));
    if (!ql || "dark light theme".includes(ql)) out.push({ id: "theme", group: "Actions", label: "Toggle dark mode", sub: "Shift+D", icon: <Moon size={16} />, run: () => { toggleTheme(); onClose(); } });
    return out;
  }, [res, q, nav]);

  useEffect(() => setIdx(0), [rows.length]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(rows.length - 1, i + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    if (e.key === "Enter") rows[idx]?.run();
    if (e.key === "Escape") onClose();
  };
  let lastGroup = "";
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[55] flex items-start justify-center p-3 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={T.fast}>
          <div className="absolute inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div initial={{ scale: 0.97, y: -8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98, opacity: 0 }} transition={T.base}
            className="glass-strong relative w-full max-w-xl overflow-hidden rounded-[24px]" onKeyDown={onKey}>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={18} className="text-muted" />
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students, register numbers, places, cameras…"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[color:var(--muted)]" />
              <Kbd>Esc</Kbd>
            </div>
            <div className="scroll-thin max-h-[52vh] overflow-y-auto p-2">
              {rows.length === 0 && <p className="p-8 text-center text-sm text-muted">No matches for “{q}”.</p>}
              {rows.map((r, i) => {
                const head = r.group !== lastGroup ? (lastGroup = r.group) : null;
                return (
                  <div key={r.id}>
                    {head && <div className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wider text-muted">{head}</div>}
                    <button onMouseEnter={() => setIdx(i)} onClick={r.run}
                      className={cx("flex w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left", i === idx && "bg-line")}>
                      <span className="grid size-7 place-items-center text-muted">{r.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{r.label}</span>
                        {r.sub && <span className="block truncate text-xs text-muted">{r.sub}</span>}
                      </span>
                      {i === idx && <CornerDownLeft size={14} className="text-muted" />}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11px] text-muted">
              <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
              <span className="flex items-center gap-1"><Kbd>↵</Kbd> open</span>
              <span className="ml-auto flex items-center gap-1"><User size={12} /> Tip: press <Kbd>g</Kbd> then <Kbd>s</Kbd> for Students</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
