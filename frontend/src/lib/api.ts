import { mockFetch } from "../demo/mock";

export const DEMO = import.meta.env.VITE_DEMO === "1" || import.meta.env.MODE === "demo";
let token = localStorage.getItem("token") || "";

export const setToken = (t: string) => {
  token = t;
  if (t) localStorage.setItem("token", t);
  else localStorage.removeItem("token");
};
export const getToken = () => token;

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any; form?: FormData } = {}): Promise<T> {
  const method = opts.method || (opts.body || opts.form ? "POST" : "GET");
  if (DEMO) return mockFetch(method, path, opts.body ?? opts.form) as Promise<T>;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, { method, headers, body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) });
  if (res.status === 401 && !path.includes("/auth/login")) {
    setToken("");
    window.dispatchEvent(new Event("auth:expired"));
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch {}
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get("content-type") || "";
  return (ct.includes("json") ? res.json() : res.blob()) as Promise<T>;
}

/** URL for <img>/<a> that need the token (media, streams, downloads). */
export const authed = (url?: string | null) => {
  if (!url) return undefined;
  if (DEMO || url.startsWith("data:")) return url;
  return url + (url.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(token);
};

export async function download(path: string, filename: string) {
  if (DEMO) {
    const blob = await mockFetch("GET", path) as Blob;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    return;
  }
  const blob = await api<Blob>(path);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
