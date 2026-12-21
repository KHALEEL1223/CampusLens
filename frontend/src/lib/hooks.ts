import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Fetch JSON with loading state; `reload()` re-fetches silently (keeps old data visible). */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const load = useCallback(async (silent = false) => {
    if (!path) return;
    const id = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const d = await api<T>(path);
      if (id === seq.current) { setData(d); setError(null); }
    } catch (e: any) {
      if (id === seq.current) setError(e.message || "Failed to load");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { load(); }, [load, ...deps]);
  return { data, setData, error, loading, reload: () => load(true) };
}

export function useHotkey(combo: string, fn: (e: KeyboardEvent) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      const parts = combo.toLowerCase().split("+");
      const key = parts.pop()!;
      const mod = parts.includes("mod");
      if (mod !== (e.metaKey || e.ctrlKey)) return;
      if (!mod && typing) return;
      if (parts.includes("shift") !== e.shiftKey) return;
      if (e.key.toLowerCase() === key) { e.preventDefault(); ref.current(e); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [combo]);
}

export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms === null) return;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
