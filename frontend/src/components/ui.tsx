import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { authed } from "../lib/api";
import { cx, initials, nameHue, STATUS, type Status } from "../lib/utils";

export const T = { fast: { duration: 0.15, ease: [0.2, 0.8, 0.2, 1] as const }, base: { duration: 0.22, ease: [0.2, 0.8, 0.2, 1] as const } };

export function Card({ className, children, as = "div", ...rest }: { className?: string; children: ReactNode; as?: "div" | "section" } & Record<string, any>) {
  const C: any = as;
  return <C className={cx("glass squircle", className)} {...rest}>{children}</C>;
}

export function CardHeader({ title, sub, action, icon }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && <span className="grid place-items-center size-8 rounded-xl bg-line text-[var(--fg)]">{icon}</span>}
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-semibold tracking-tight truncate">{title}</h3>
          {sub && <p className="text-xs text-muted truncate">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "soft" | "danger"; size?: "sm" | "md"; icon?: ReactNode; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "soft", size = "md", icon, loading, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 font-medium transition-[background,transform,box-shadow,opacity] duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap",
        size === "sm" ? "h-8 px-3 text-[13px] rounded-[10px]" : "h-10 px-4 text-sm rounded-[13px]",
        variant === "primary" && "bg-coral text-white shadow-[0_6px_20px_-8px_rgba(255,106,61,0.8)] hover:bg-coral-600",
        variant === "soft" && "bg-[var(--glass-strong)] border border-[var(--line)] hover:border-[color:var(--muted)]/40",
        variant === "ghost" && "hover:bg-line",
        variant === "danger" && "bg-absent/10 text-absent hover:bg-absent/20",
        className,
      )}
      {...rest}
    >
      {loading ? <span className="size-4 rounded-full border-2 border-current border-t-transparent animate-spin" /> : icon}
      {children}
    </button>
  );
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: ReactNode; icon?: ReactNode }>(
  function Input({ label, hint, icon, className, ...rest }, ref) {
    return (
      <label className="block">
        {label && <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>}
        <span className="relative block">
          {icon && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">{icon}</span>}
          <input
            ref={ref}
            className={cx("h-10 w-full rounded-[12px] border border-[var(--line)] bg-[var(--glass-strong)] px-3 text-sm outline-none transition focus:border-coral/60 focus:ring-4 focus:ring-coral/10 placeholder:text-[color:var(--muted)]/70", !!icon && "pl-9", className)}
            {...rest}
          />
        </span>
        {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
      </label>
    );
  });

export function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>}
      <select className={cx("h-10 w-full rounded-[12px] border border-[var(--line)] bg-[var(--glass-strong)] px-3 text-sm outline-none focus:border-coral/60 focus:ring-4 focus:ring-coral/10", className)} {...rest}>
        {children}
      </select>
    </label>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 text-left" role="switch" aria-checked={checked}>
      <span>
        {label && <span className="block text-sm font-medium">{label}</span>}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span className={cx("relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200", checked ? "bg-teal" : "bg-line border border-[var(--line)]")}>
        <motion.span layout transition={T.fast} className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow", checked ? "right-0.5" : "left-0.5")} />
      </span>
    </button>
  );
}

export function Avatar({ name, src, size = 36, ring }: { name: string; src?: string | null; size?: number; ring?: string }) {
  const h = nameHue(name);
  return src ? (
    <img src={authed(src)} alt={name} width={size} height={size} loading="lazy"
      className="shrink-0 rounded-[30%] object-cover bg-line" style={{ width: size, height: size, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-[30%] font-display font-semibold"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `hsl(${h} 70% 55% / 0.16)`, color: `hsl(${h} 55% 42%)`, boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>
      {initials(name)}
    </span>
  );
}

export function StatusPill({ status, small }: { status?: string | null; small?: boolean }) {
  if (!status) return <span className={cx("inline-flex items-center rounded-full bg-line px-2 text-muted", small ? "h-5 text-[11px]" : "h-6 text-xs")}>Not marked</span>;
  const s = STATUS[status as Status];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2 font-medium", small ? "h-5 text-[11px]" : "h-6 text-xs")}
      style={{ background: `color-mix(in srgb, ${s.color} 14%, transparent)`, color: s.color }}>
      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "coral" | "teal" | "warn" | "danger"; className?: string }) {
  return (
    <span className={cx("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium",
      tone === "neutral" && "bg-line text-muted", tone === "coral" && "bg-coral/12 text-coral-600 dark:text-coral",
      tone === "teal" && "bg-teal/12 text-teal", tone === "warn" && "bg-late/12 text-late", tone === "danger" && "bg-absent/12 text-absent", className)}>
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} />;
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-line text-muted">{icon}</span>
      <p className="font-display font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center p-0 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={T.fast}>
          <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div role="dialog" aria-modal
            className={cx("glass-strong relative flex max-h-[92vh] w-full flex-col rounded-t-[26px] sm:rounded-[26px]", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}
            initial={{ y: 24, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 16, scale: 0.98, opacity: 0 }} transition={T.base}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
              <button onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-line" aria-label="Close"><X size={16} /></button>
            </div>
            <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Tabs<K extends string>({ value, onChange, items, className }: { value: K; onChange: (k: K) => void; items: { key: K; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cx("inline-flex rounded-[13px] bg-line p-1", className)}>
      {items.map((it) => (
        <button key={it.key} onClick={() => onChange(it.key)} className={cx("relative h-8 rounded-[10px] px-3 text-[13px] font-medium transition-colors", value === it.key ? "" : "text-muted hover:text-[var(--fg)]")}>
          {value === it.key && <motion.span layoutId={`tab-${items.map((i) => i.key).join("")}`} transition={T.base} className="absolute inset-0 rounded-[10px] bg-[var(--glass-strong)] shadow-sm" />}
          <span className="relative">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone = "neutral", loading }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: "neutral" | "coral" | "teal"; loading?: boolean }) {
  return (
    <Card className="relative overflow-hidden p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon && <span className={cx("grid size-7 place-items-center rounded-lg", tone === "coral" ? "bg-coral/12 text-coral" : tone === "teal" ? "bg-teal/12 text-teal" : "bg-line text-muted")}>{icon}</span>}
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-20" /> : <div className="mt-2 font-display text-[30px] font-semibold leading-none tracking-tight tnum">{value}</div>}
      {sub && <div className="mt-2 text-xs text-muted">{sub}</div>}
    </Card>
  );
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--glass-strong)] px-1 font-mono text-[10px] text-muted">{children}</kbd>;
}
