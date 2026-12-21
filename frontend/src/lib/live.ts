import { useEffect, useRef } from "react";
import { DEMO, getToken } from "./api";
import { demoBus } from "../demo/mock";

export type LiveEvent = { type: string; [k: string]: any };
type Fn = (e: LiveEvent) => void;
const listeners = new Set<Fn>();
let ws: WebSocket | null = null;
let retry = 0;
let started = false;

function connect() {
  if (DEMO) {
    demoBus.on((e) => listeners.forEach((l) => l(e)));
    return;
  }
  const t = getToken();
  if (!t) { started = false; return; }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/api/ws?token=${encodeURIComponent(t)}`);
  ws.onopen = () => { retry = 0; };
  ws.onmessage = (m) => { try { const e = JSON.parse(m.data); listeners.forEach((l) => l(e)); } catch {} };
  ws.onclose = () => { ws = null; setTimeout(connect, Math.min(15000, 1000 * 2 ** retry++)); };
  setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000);
}

export function useLive(fn: Fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!started) { started = true; connect(); }
    const l: Fn = (e) => ref.current(e);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
}
