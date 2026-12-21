import { useEffect, useRef } from "react";

const NAMES = ["Aisha", "Rohan", "Priya", "Kabir", "Meera", "Arjun", "Zara", "Dev", "Ira", "Yash", "Sneha", "Faizan"];

/** Simulated CCTV view for demo cameras: a stylised room with moving people and recognition boxes. */
export function DemoFeed({ seed, label }: { seed: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let raf = 0, t0 = performance.now();
    let rnd = seed * 9301 + 49297;
    const r = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
    const people = Array.from({ length: 3 + (seed % 4) }, (_, i) => ({
      x: 0.1 + r() * 0.8, y: 0.45 + r() * 0.35, s: 0.6 + r() * 0.6, vx: (r() - 0.5) * 0.02, ph: r() * 6,
      name: NAMES[(seed * 3 + i) % NAMES.length], known: r() > 0.15, conf: 80 + Math.floor(r() * 19),
    }));
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 90) return;            // ~11 fps is plenty for a CCTV look
      last = now;
      const cw = Math.round(c.clientWidth * devicePixelRatio), ch = Math.round(c.clientHeight * devicePixelRatio);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const w = cw, h = ch;
      const t = (now - t0) / 1000;
      ctx.fillStyle = "#151820"; ctx.fillRect(0, 0, w, h);
      // floor + back wall
      ctx.fillStyle = "#1c2029"; ctx.fillRect(0, h * 0.55, w, h * 0.45);
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      for (let i = -10; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(w / 2 + i * w * 0.02, h * 0.55); ctx.lineTo(w / 2 + i * w * 0.12, h); ctx.stroke(); }
      ctx.fillStyle = "#232836"; ctx.fillRect(w * 0.2, h * 0.12, w * 0.6, h * 0.22); // board
      for (let i = 0; i < 4; i++) { ctx.fillStyle = "#262b38"; ctx.fillRect(w * (0.08 + i * 0.23), h * 0.78, w * 0.16, h * 0.05); }
      people.sort((a, b) => a.y - b.y).forEach((p) => {
        const x = (p.x + Math.sin(t * 0.3 + p.ph) * 0.04) * w, y = p.y * h, s = p.s * h * 0.22;
        ctx.fillStyle = "rgba(160,170,190,0.25)";
        ctx.beginPath(); ctx.ellipse(x, y + s * 0.9, s * 0.42, s * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(200,205,220,0.35)";
        ctx.beginPath(); ctx.ellipse(x, y, s * 0.22, s * 0.28, 0, 0, Math.PI * 2); ctx.fill();
        const col = p.known ? "#2dd4bf" : "#ff6a3d";
        ctx.strokeStyle = col; ctx.lineWidth = 2 * devicePixelRatio;
        ctx.strokeRect(x - s * 0.3, y - s * 0.36, s * 0.6, s * 0.72);
        const txt = p.known ? `${p.name} ${p.conf}%` : (Math.floor(t + p.ph) % 3 ? "Identifying…" : "Unknown");
        ctx.font = `600 ${11 * devicePixelRatio}px Geist Variable, sans-serif`;
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = col; ctx.fillRect(x - s * 0.3, y - s * 0.36 - 16 * devicePixelRatio, tw + 8 * devicePixelRatio, 16 * devicePixelRatio);
        ctx.fillStyle = "#0b0d12"; ctx.fillText(txt, x - s * 0.3 + 4 * devicePixelRatio, y - s * 0.36 - 4 * devicePixelRatio);
      });
      // noise + timestamp
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      for (let i = 0; i < 120; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = `${10 * devicePixelRatio}px JetBrains Mono Variable, monospace`;
      ctx.fillText(new Date().toLocaleTimeString(), 10 * devicePixelRatio, h - 10 * devicePixelRatio);
      ctx.fillText("SIMULATED · DEMO", w - 120 * devicePixelRatio, h - 10 * devicePixelRatio);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [seed]);
  return <canvas ref={ref} className="h-full w-full" aria-label={`Simulated feed ${label ?? ""}`} />;
}
