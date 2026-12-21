import { AnimatePresence, motion } from "motion/react";
import {
  Bell, CalendarCheck2, Camera, ChevronRight, ClipboardList, FileBarChart2, LayoutDashboard, LogOut, Map, Menu, Moon,
  Search, Settings, ShieldAlert, Sun, UserPlus, Users, UsersRound, X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { api, DEMO } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useHotkey } from "../lib/hooks";
import { useLive } from "../lib/live";
import type { Alert, Role } from "../lib/types";
import { ago, cx } from "../lib/utils";
import { CommandPalette } from "./CommandPalette";
import { useToast } from "./toast";
import { Avatar, Kbd, T } from "./ui";

type Item = { to: string; label: string; icon: ReactNode; key?: string };
export function navFor(role: Role, childId?: number): Item[] {
  if (role === "admin")
    return [
      { to: "/", label: "Overview", icon: <LayoutDashboard size={18} />, key: "g o" },
      { to: "/live", label: "Live campus", icon: <Map size={18} />, key: "g l" },
      { to: "/attendance", label: "Attendance", icon: <CalendarCheck2 size={18} />, key: "g a" },
      { to: "/students", label: "Students", icon: <Users size={18} />, key: "g s" },
      { to: "/enroll", label: "Enrol", icon: <UserPlus size={18} />, key: "g e" },
      { to: "/cameras", label: "Cameras & places", icon: <Camera size={18} />, key: "g c" },
      { to: "/classes", label: "Classes & timetable", icon: <ClipboardList size={18} /> },
      { to: "/alerts", label: "Alerts", icon: <ShieldAlert size={18} /> },
      { to: "/reports", label: "Reports", icon: <FileBarChart2 size={18} /> },
      { to: "/users", label: "Users", icon: <UsersRound size={18} /> },
      { to: "/settings", label: "Settings", icon: <Settings size={18} /> },
    ];
  if (role === "teacher")
    return [
      { to: "/", label: "My day", icon: <LayoutDashboard size={18} /> },
      { to: "/attendance", label: "Attendance", icon: <CalendarCheck2 size={18} /> },
      { to: "/live", label: "Live campus", icon: <Map size={18} /> },
      { to: "/students", label: "My students", icon: <Users size={18} /> },
      { to: "/alerts", label: "Alerts", icon: <ShieldAlert size={18} /> },
      { to: "/reports", label: "Reports", icon: <FileBarChart2 size={18} /> },
    ];
  if (role === "student")
    return [
      { to: "/", label: "My dashboard", icon: <LayoutDashboard size={18} /> },
      { to: "/history", label: "My location history", icon: <Map size={18} /> },
      { to: "/alerts", label: "Notifications", icon: <Bell size={18} /> },
    ];
  return [
    { to: "/", label: "My child", icon: <LayoutDashboard size={18} /> },
    { to: "/history", label: "Location history", icon: <Map size={18} /> },
    { to: "/alerts", label: "Notifications", icon: <Bell size={18} /> },
  ];
}

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", teacher: "Teacher", student: "Student", parent: "Parent" };

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle("dark", d);
    localStorage.setItem("theme", d ? "dark" : "light");
  };
  return { dark, toggle };
}

export function Shell({ children }: { children: ReactNode }) {
  const { me, logout } = useAuth();
  const nav = navFor(me!.role);
  const { dark, toggle } = useTheme();
  const [palette, setPalette] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [bell, setBell] = useState(false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [unread, setUnread] = useState(0);
  const [pulse, setPulse] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const loadAlerts = () => api<{ items: Alert[]; unread: number }>("/api/alerts?limit=12").then((r) => { setAlerts(r.items); setUnread(r.unread); }).catch(() => {});
  useEffect(() => { loadAlerts(); }, []);
  useEffect(() => setMobile(false), [loc.pathname]);
  useHotkey("mod+k", () => setPalette((p) => !p));
  useHotkey("/", () => setPalette(true));
  useHotkey("shift+d", toggle);
  // g + letter navigation
  useEffect(() => {
    let g = 0;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || e.metaKey || e.ctrlKey) return;
      if (e.key === "g") { g = Date.now(); return; }
      if (Date.now() - g < 900) {
        const it = nav.find((n) => n.key === `g ${e.key}`);
        if (it) { navigate(it.to); g = 0; }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [nav, navigate]);

  useLive((e) => {
    if (e.type === "sighting") { setPulse(true); setTimeout(() => setPulse(false), 900); }
    if (e.type === "alert") {
      loadAlerts();
      if (e.severity !== "info") toast.push({ title: e.title, body: e.message, tone: e.severity === "critical" ? "error" : "info" });
    }
  });

  const SideNav = (
    <nav className="flex h-full flex-col gap-1 p-3">
      <div className="mb-4 flex items-center gap-2.5 px-2 pt-1">
        <img src="/favicon.svg" className="size-9" alt="" />
        <div>
          <div className="font-display text-[17px] font-bold leading-none tracking-tight">{me!.app_name}</div>
          <div className="mt-1 text-[11px] text-muted">{ROLE_LABEL[me!.role]} workspace{DEMO && " · demo"}</div>
        </div>
      </div>
      {nav.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.to === "/"}
          className={({ isActive }) => cx("group relative flex h-10 items-center gap-3 rounded-[12px] px-3 text-[14px] transition-colors", isActive ? "font-medium" : "text-muted hover:bg-line hover:text-[var(--fg)]")}>
          {({ isActive }) => (
            <>
              {isActive && <motion.span layoutId="nav-active" transition={T.base} className="absolute inset-0 rounded-[12px] bg-[var(--glass-strong)] shadow-sm ring-1 ring-[var(--line)]" />}
              <span className={cx("relative", isActive && "text-coral")}>{n.icon}</span>
              <span className="relative flex-1">{n.label}</span>
              {n.to === "/alerts" && unread > 0 && <span className="relative rounded-full bg-coral px-1.5 text-[11px] font-semibold text-white tnum">{unread}</span>}
            </>
          )}
        </NavLink>
      ))}
      <div className="mt-auto space-y-2 pt-4">
        <button onClick={() => setPalette(true)} className="flex h-10 w-full items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--glass-strong)] px-3 text-sm text-muted hover:text-[var(--fg)]">
          <Search size={16} /> <span className="flex-1 text-left">Search</span> <Kbd>Ctrl</Kbd><Kbd>K</Kbd>
        </button>
        <div className="flex items-center gap-2.5 rounded-[14px] p-2">
          <Avatar name={me!.name} size={34} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{me!.name}</div>
            <div className="truncate text-[11px] text-muted">{me!.email}</div>
          </div>
          <button onClick={() => { logout(); navigate("/"); }} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-line hover:text-[var(--fg)]" title="Sign out"><LogOut size={16} /></button>
        </div>
      </div>
    </nav>
  );

  const current = nav.find((n) => (n.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(n.to)));
  return (
    <div className="relative min-h-full">
      <div className="backdrop" />
      <aside className="glass fixed inset-y-3 left-3 z-30 hidden w-[248px] rounded-[26px] lg:block">{SideNav}</aside>
      <AnimatePresence>
        {mobile && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/30" onClick={() => setMobile(false)} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={T.base} className="glass-strong absolute inset-y-0 left-0 w-[270px] rounded-r-[26px]">{SideNav}</motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 lg:pl-[264px]">
        <header className="sticky top-0 z-20 px-3 pt-3 sm:px-5">
          <div className="glass flex h-14 items-center gap-2 rounded-[20px] px-3">
            <button className="grid size-9 place-items-center rounded-xl hover:bg-line lg:hidden" onClick={() => setMobile(true)} aria-label="Menu"><Menu size={18} /></button>
            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-muted sm:inline">{me!.app_name}</span>
              <ChevronRight size={14} className="hidden text-muted sm:inline" />
              <span className="truncate font-medium">{current?.label ?? "Details"}</span>
            </div>
            <div className="ml-auto flex items-center gap-1">
              <span className={cx("mr-2 hidden items-center gap-2 rounded-full px-2.5 py-1 text-xs sm:flex", pulse ? "bg-teal/15 text-teal" : "bg-line text-muted")} title="Live recognition feed">
                <span className="live-dot size-2 rounded-full bg-teal text-teal" /> Live
              </span>
              <button onClick={() => setPalette(true)} className="grid size-9 place-items-center rounded-xl hover:bg-line sm:hidden" aria-label="Search"><Search size={18} /></button>
              <button onClick={toggle} className="grid size-9 place-items-center rounded-xl hover:bg-line" aria-label="Toggle theme" title="Toggle theme (Shift+D)">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={dark ? "m" : "s"} initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={T.fast}>
                    {dark ? <Moon size={18} /> : <Sun size={18} />}
                  </motion.span>
                </AnimatePresence>
              </button>
              <div className="relative">
                <button onClick={() => setBell((b) => !b)} className="relative grid size-9 place-items-center rounded-xl hover:bg-line" aria-label="Notifications">
                  <Bell size={18} />
                  {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-coral ring-2 ring-[var(--bg)]" />}
                </button>
                <AnimatePresence>
                  {bell && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setBell(false)} />
                      <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={T.fast}
                        className="glass-strong absolute right-0 top-11 z-40 w-[340px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[20px]">
                        <div className="flex items-center justify-between border-b border-line px-4 py-3">
                          <span className="font-display font-semibold">Notifications</span>
                          <button className="text-xs text-coral" onClick={async () => { await api("/api/alerts/read-all", { method: "POST" }); loadAlerts(); }}>Mark all read</button>
                        </div>
                        <div className="scroll-thin max-h-[380px] overflow-y-auto">
                          {alerts.length === 0 && <p className="p-6 text-center text-sm text-muted">You're all caught up.</p>}
                          {alerts.map((a) => (
                            <button key={a.id} onClick={() => { setBell(false); navigate(a.student_id && me!.role !== "student" ? `/students/${a.student_id}` : "/alerts"); api(`/api/alerts/${a.id}/read`, { method: "POST" }); }}
                              className="flex w-full gap-3 border-b border-line px-4 py-3 text-left last:border-0 hover:bg-line">
                              <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", a.read ? "bg-transparent" : a.severity === "critical" ? "bg-absent" : "bg-coral")} />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium leading-snug">{a.title}</span>
                                <span className="block truncate text-xs text-muted">{a.message}</span>
                                <span className="mt-0.5 block text-[11px] text-muted">{ago(a.ts)}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                        <button onClick={() => { setBell(false); navigate("/alerts"); }} className="w-full border-t border-line py-2.5 text-sm text-muted hover:text-[var(--fg)]">See all</button>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>
        <AnimatePresence mode="wait">
          <motion.main key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={T.base} className="px-3 pb-16 pt-5 sm:px-5 lg:pr-6">
            {children}
          </motion.main>
        </AnimatePresence>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} nav={nav} toggleTheme={toggle} />
      {mobile && <button className="fixed right-4 top-4 z-50 lg:hidden" onClick={() => setMobile(false)}><X /></button>}
    </div>
  );
}
