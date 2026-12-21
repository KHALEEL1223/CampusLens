import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, setToken, getToken } from "./api";
import type { Me } from "./types";

interface AuthCtx { me: Me | null; loading: boolean; login: (l: string, p: string) => Promise<Me>; logout: () => void; refresh: () => Promise<void> }
const Ctx = createContext<AuthCtx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!!getToken());

  const refresh = useCallback(async () => {
    if (!getToken()) { setLoading(false); return; }
    try { setMe(await api<Me>("/api/auth/me")); } catch { setMe(null); setToken(""); }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const onExpire = () => setMe(null);
    window.addEventListener("auth:expired", onExpire);
    return () => window.removeEventListener("auth:expired", onExpire);
  }, [refresh]);

  const login = async (l: string, p: string) => {
    const r = await api<{ token: string; user: Me }>("/api/auth/login", { body: { login: l, password: p } });
    setToken(r.token);
    setMe(r.user);
    return r.user;
  };
  const logout = () => { setToken(""); setMe(null); };
  return <Ctx.Provider value={{ me, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
