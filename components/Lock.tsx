"use client";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";
import { openApp, unlock, unlockGoogle } from "@/lib/sync";
import { useSync } from "./ui";

const MESSAGE = { wrong: "That passcode isn’t right.", too_many: "Too many tries. Wait 15 minutes, then try again.", failed: "Couldn’t reach your planner. Check the connection and try again.", google: "Google sign-in didn’t finish. Try again.", ok: "" };

export default function Lock() {
  const { phase, problem, google } = useSync(), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<keyof typeof MESSAGE>("ok");
  useEffect(() => {
    if (phase !== "locked" || !google) return;
    void authClient.getSession().then(async ({ data }) => {
      if (!data?.session) return;
      setBusy(true);
      const r = await unlockGoogle();
      setBusy(false);
      if (r !== "ok") setError("google");
    }).catch(() => {});
  }, [phase, google]);
  if (phase === "loading" || phase === "connecting") return <div className="boot" aria-busy="true"><p role="status">{phase === "connecting" ? "Opening your planner…" : ""}</p></div>;
  const tables = problem === "no_tables" && <p>The database has no tables yet. Run <code>db/schema.sql</code> in Neon’s SQL Editor.</p>;
  return (
    <main className="boot">
      {phase === "unreachable" ? (
        <div className="gate"><h1>Can’t open your planner yet</h1>{tables || <p>This device needs a connection the first time. After that it works offline.</p>}<button type="button" className="btn go" onClick={() => void openApp()}>Try again</button></div>
      ) : (
        <div className="gate">
          <h1 className="row"><img src="/icon.svg" alt="" width={48} height={48} />Dayrise</h1>
          {google && <form action="/api/auth/google" method="get"><button type="submit" className="btn go" disabled={busy}>Continue with Google</button></form>}
          {google && <p className="soft" style={{ textAlign: "center" }}>or use the passcode</p>}
          <form onSubmit={async (e) => { e.preventDefault(); if (!code || busy) return; setBusy(true); const r = await unlock(code); setBusy(false); setError(r); if (r === "wrong") setCode(""); }}>
            <input className="sr" type="text" name="username" autoComplete="username" value="dayrise" readOnly tabIndex={-1} aria-hidden="true" />
            <label className="f">Passcode<input type="password" autoComplete="current-password" autoFocus={!google} required maxLength={200} value={code} onChange={(e) => setCode(e.target.value)} aria-describedby="gate-error" aria-invalid={error !== "ok"} /></label>
            <div id="gate-error" role="alert">{tables || (error !== "ok" && <p>{MESSAGE[error]}</p>)}</div>
            <button className="btn go" disabled={busy}>{busy ? "Unlocking…" : "Unlock"}</button>
          </form>
        </div>
      )}
    </main>
  );
}
