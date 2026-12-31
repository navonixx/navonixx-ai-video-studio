"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  needEmail: boolean;
  constructor(message: string, needEmail = false) { super(message); this.needEmail = needEmail; }
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  if (!r) throw new ApiError("Can't reach the server. Check your connection.");
  const d = await r.json().catch(() => ({ error: "The server gave no usable answer" }));
  if (!r.ok) throw new ApiError(d.error, Boolean(d.needEmail));
  return d as T;
}

/** Loads something and keeps it fresh: quickly while a video is being made, slowly otherwise. */
export function useLive<T>(path: string, active: (d: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const test = useRef(active);
  useEffect(() => { test.current = active; });
  const load = useCallback(async () => {
    try { const d = await api<T>(path); setData(d); setError(""); return test.current(d); } catch (e) { setError((e as Error).message); return false; }
  }, [path]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const loop = async () => { const fast = document.visibilityState === "visible" && (await load()); if (!gone) timer = setTimeout(loop, fast ? 3000 : 15_000); };
    void loop();
    return () => { gone = true; clearTimeout(timer); };
  }, [load]);
  return { data, setData, error, load };
}
