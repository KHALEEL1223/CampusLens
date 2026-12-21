export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export const initials = (name = "") =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

const HUES = [14, 168, 36, 200, 330, 96, 260, 0];
export const nameHue = (name = "") => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
};

export const fmtTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";

export const fmtDate = (iso?: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  iso ? new Date(iso).toLocaleDateString([], opts) : "—";

export const ago = (iso?: string | null) => {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};

export const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const shiftDay = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const pct = (v?: number | null) => (v === null || v === undefined ? "—" : `${Math.round(v)}%`);

export const STATUS = {
  present: { label: "Present", color: "var(--color-present)" },
  late: { label: "Late", color: "var(--color-late)" },
  absent: { label: "Absent", color: "var(--color-absent)" },
  excused: { label: "Excused", color: "var(--color-excused)" },
} as const;
export type Status = keyof typeof STATUS;

export const KIND_LABEL: Record<string, string> = {
  classroom: "Classroom", lab: "Lab", corridor: "Corridor", gate: "Gate", library: "Library",
  canteen: "Canteen", office: "Office", restricted: "Restricted", ground: "Ground",
};
