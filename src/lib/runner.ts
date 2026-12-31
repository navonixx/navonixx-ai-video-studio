import { spawn } from "node:child_process";
import { googleToken } from "../engine/google.ts";

/** Starts the separate program that makes one video: a Cloud Run job, or a process on your own computer. */
export async function startWorker(id: string) {
  const { RENDER_JOB } = process.env; // projects/<project>/locations/<region>/jobs/<job>
  if (RENDER_JOB) {
    const r = await fetch(`https://run.googleapis.com/v2/${RENDER_JOB}:run`, { method: "POST", headers: { Authorization: `Bearer ${await googleToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ overrides: { containerOverrides: [{ args: ["src/worker.ts", id] }] } }), signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Cloud Run answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return;
  }
  spawn(process.execPath, ["src/worker.ts", id], { cwd: /* turbopackIgnore: true */ process.cwd(), detached: true, stdio: "ignore", windowsHide: true }).unref();
}
