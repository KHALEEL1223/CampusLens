import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { T } from "./ui";

type Tone = "success" | "error" | "info";
interface Toast { id: number; title: string; body?: string; tone: Tone; undo?: () => void | Promise<void>; ms: number }
interface Ctx { push: (t: Omit<Toast, "id" | "ms" | "tone"> & { tone?: Tone; ms?: number }) => void }
const C = createContext<Ctx>(null!);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const id = useRef(0);
  const close = useCallback((tid: number) => setItems((x) => x.filter((t) => t.id !== tid)), []);
  const push: Ctx["push"] = useCallback((t) => {
    const tid = ++id.current;
    const ms = t.ms ?? (t.undo ? 6000 : 3800);
    setItems((x) => [...x.slice(-3), { id: tid, tone: t.tone ?? "success", ms, ...t }]);
    setTimeout(() => close(tid), ms);
  }, [close]);
  return (
    <C.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:left-auto sm:items-end">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={T.base}
              className="glass-strong pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-[18px] px-4 py-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5">
                  {t.tone === "success" ? <CheckCircle2 size={18} className="text-present" /> : t.tone === "error" ? <AlertTriangle size={18} className="text-absent" /> : <Info size={18} className="text-teal" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t.title}</p>
                  {t.body && <p className="mt-0.5 text-xs text-muted">{t.body}</p>}
                </div>
                {t.undo && (
                  <button className="rounded-lg px-2 py-1 text-sm font-semibold text-coral hover:bg-coral/10" onClick={async () => { close(t.id); await t.undo!(); }}>Undo</button>
                )}
                <button onClick={() => close(t.id)} className="grid size-6 place-items-center rounded-md text-muted hover:bg-line" aria-label="Dismiss"><X size={14} /></button>
              </div>
              <motion.span className="absolute bottom-0 left-0 h-0.5 bg-coral/60" initial={{ width: "100%" }} animate={{ width: 0 }} transition={{ duration: t.ms / 1000, ease: "linear" }} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </C.Provider>
  );
}
export const useToast = () => useContext(C);
