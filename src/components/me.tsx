"use client";
import { createContext, useCallback, useContext, useState } from "react";
import type { Me } from "../lib/me.ts";
import { api } from "./api.ts";
import { AskEmail } from "./ask-email.tsx";

type Ctx = { me: Me; refresh: () => Promise<void>; /** Asks for an email; `then` runs once the person is signed in. */ ask: (reason: string, then?: () => void) => void };
const MeContext = createContext<Ctx | null>(null);
export const useMe = () => useContext(MeContext)!;

export function MeProvider({ first, children }: { first: Me; children: React.ReactNode }) {
  const [me, setMe] = useState(first);
  const [open, setOpen] = useState<{ reason: string; then?: () => void } | null>(null);
  const refresh = useCallback(async () => setMe(await api<Me>("/api/me")), []);
  const ask = useCallback((reason: string, then?: () => void) => {
    setOpen({ reason, then });
    void api("/api/visit", "POST", { event: "asked" }).catch(() => {});
  }, []);
  return (
    <MeContext value={{ me, refresh, ask }}>
      {children}
      {open && <AskEmail reason={open.reason} offer={me.offer} onClose={() => setOpen(null)} onDone={async () => { await refresh(); const { then } = open; setOpen(null); then?.(); }} />}
    </MeContext>
  );
}
