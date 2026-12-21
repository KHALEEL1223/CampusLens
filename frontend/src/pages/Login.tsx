import { motion } from "motion/react";
import { ArrowRight, GraduationCap, Lock, ShieldCheck, User, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "../components/toast";
import { Button, Input, T } from "../components/ui";
import { DEMO } from "../lib/api";
import { useAuth } from "../lib/auth";

const DEMOS = [
  { role: "Admin", login: "admin@school.local", pw: "admin123", icon: <ShieldCheck size={16} /> },
  { role: "Teacher", login: "teacher@demo.local", pw: "teacher123", icon: <Users size={16} /> },
  { role: "Student", login: "student@demo.local", pw: "student123", icon: <GraduationCap size={16} /> },
  { role: "Parent", login: "parent@demo.local", pw: "parent123", icon: <User size={16} /> },
];

const NAMES = ["Aisha K.", "Rohan V.", "Priya N.", "Kabir S.", "Meera I.", "Arjun S."];

function Scene() {
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 1600); return () => clearInterval(id); }, []);
  const faces = [{ x: 18, y: 34, s: 1 }, { x: 46, y: 26, s: 0.75 }, { x: 70, y: 40, s: 0.9 }, { x: 34, y: 62, s: 0.6 }, { x: 60, y: 66, s: 0.7 }];
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[28px] border border-white/10 bg-[#0e1016]">
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.06) 1px, transparent 1px)", backgroundSize: "28px 28px" }} />
      <div className="scan-line" />
      {faces.map((f, i) => {
        const known = (tick + i) % 5 !== 0;
        const size = 64 * f.s;
        return (
          <motion.div key={i} className="absolute" style={{ left: `${f.x}%`, top: `${f.y}%` }} animate={{ x: [0, 6, -4, 0], y: [0, -3, 2, 0] }} transition={{ duration: 6 + i, repeat: Infinity, ease: "easeInOut" }}>
            <div className="rounded-full bg-gradient-to-b from-white/25 to-white/5" style={{ width: size * 0.62, height: size * 0.78, margin: "0 auto" }} />
            <div className="absolute -inset-2 rounded-[10px] border-2 transition-colors duration-300" style={{ borderColor: known ? "#2dd4bf" : "#ff6a3d", width: size * 0.62 + 16, height: size * 0.78 + 16 }} />
            <motion.div key={tick} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={T.base}
              className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#0e1016]" style={{ background: known ? "#2dd4bf" : "#ff6a3d" }}>
              {known ? `${NAMES[(i + tick) % NAMES.length]} · ${88 + ((i * 7 + tick) % 11)}%` : "Identifying…"}
            </motion.div>
          </motion.div>
        );
      })}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-black/50 px-4 py-2 font-mono text-[11px] text-white/80">
        <span>CAM 1st floor · Class 101</span>
        <span className="flex items-center gap-1.5"><span className="live-dot size-1.5 rounded-full bg-[#2dd4bf] text-[#2dd4bf]" /> REC</span>
      </div>
      <div className="absolute bottom-3 left-3 right-3 flex gap-2">
        {["Far faces (12px+)", "Multi-frame voting", "Anti-spoof"].map((t) => (
          <span key={t} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur">{t}</span>
        ))}
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const [l, setL] = useState("");
  const [p, setP] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (lg = l, pw = p) => {
    setBusy(true); setErr("");
    try { const u = await login(lg, pw); toast.push({ title: `Welcome, ${u.name.split(" ")[0]}` }); }
    catch (e: any) { setErr(e.message || "Sign-in failed"); }
    finally { setBusy(false); }
  };
  return (
    <div className="relative grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="backdrop" />
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0b0d12] p-10 text-white lg:flex">
        <div className="absolute -left-40 -top-40 size-[520px] rounded-full bg-[#ff6a3d]/20 blur-[120px]" />
        <div className="absolute -bottom-40 right-0 size-[480px] rounded-full bg-[#14b8a6]/20 blur-[120px]" />
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" className="size-10" alt="" />
          <span className="font-display text-xl font-bold tracking-tight">CampusLens</span>
        </div>
        <div className="relative">
          <h1 className="max-w-lg font-display text-5xl font-semibold leading-[1.02] tracking-tight">
            Attendance that <span className="text-[#ff6a3d]">marks itself.</span>
          </h1>
          <p className="mt-4 max-w-md text-[15px] text-white/60">CCTV face recognition that knows who is in which room, even from the back row. Every student, parent, teacher and admin gets their own view.</p>
          <div className="mt-8 max-w-xl"><Scene /></div>
        </div>
        <p className="relative text-xs text-white/40">Runs fully offline on the school's own PC. No cloud, no API keys.</p>
      </div>

      <div className="relative z-10 flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={T.base} className="glass-strong w-full max-w-md rounded-[28px] p-7">
          <div className="mb-6 lg:hidden flex items-center gap-2"><img src="/favicon.svg" className="size-9" alt="" /><span className="font-display text-lg font-bold">CampusLens</span></div>
          <h2 className="font-display text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Use your email, register number or phone.</p>
          <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <Input label="Login" value={l} onChange={(e) => setL(e.target.value)} placeholder="admin@school.local or 21AD1001" icon={<User size={16} />} autoFocus autoComplete="username" />
            <Input label="Password" type="password" value={p} onChange={(e) => setP(e.target.value)} placeholder="••••••••" icon={<Lock size={16} />} autoComplete="current-password" />
            {err && <motion.p initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: [0, -4, 4, 0] }} className="text-sm text-absent">{err}</motion.p>}
            <Button variant="primary" className="w-full" loading={busy} type="submit">Sign in <ArrowRight size={16} /></Button>
          </form>
          <div className="mt-6">
            <div className="mb-2 flex items-center gap-2 text-xs text-muted"><span className="h-px flex-1 bg-line" />{DEMO ? "Explore the demo as" : "Sample accounts"}<span className="h-px flex-1 bg-line" /></div>
            <div className="grid grid-cols-2 gap-2">
              {DEMOS.map((d) => (
                <button key={d.role} onClick={() => { setL(d.login); setP(d.pw); submit(d.login, d.pw); }}
                  className="flex items-center gap-2 rounded-[14px] border border-[var(--line)] bg-[var(--glass)] px-3 py-2.5 text-left text-sm transition hover:-translate-y-0.5 hover:border-coral/40">
                  <span className="grid size-7 place-items-center rounded-lg bg-coral/10 text-coral">{d.icon}</span>
                  <span><span className="block font-medium">{d.role}</span><span className="block text-[11px] text-muted">{d.pw}</span></span>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
