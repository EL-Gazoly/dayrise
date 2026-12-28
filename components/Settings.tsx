"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import { dayName, today } from "@/lib/dates";
import * as m from "@/lib/model";
import { all, eraseAll, importJSON, isPersisted, put, remove, serialize, settings, uid } from "@/lib/store";
import { act, close, open, toast } from "@/lib/ui";
import type { RuleInput, Settings as S } from "@/lib/types";
import { lockDevice, pendingCount, syncNow } from "@/lib/sync";
import { disablePush, enablePush, remindOn, setRemind, testPush } from "@/lib/push";
import { getInstall, install, reloadApp, subscribeInstall } from "./usePWA";
import { Field, Modal, Pick, plural, Toggle, useStore, useSync } from "./ui";

const set = (p: Partial<S>) => put("settings", "settings", p);
function download(name: string, data: string, type: string) {
  // An installed iPhone app handles a download badly; its share sheet can save the file properly.
  const file = new File([data], name, { type });
  if (getInstall().ios && type === "application/json" && navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
/** Two daily alarms in the person's own calendar: these ring even when the app is closed. */
function calendarFile() {
  const c = settings(), d = today().replace(/-/g, ""), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const ev = (id: string, time: string, title: string) => ["BEGIN:VEVENT", `UID:${id}@dayrise`, `DTSTAMP:${stamp}`, `DTSTART:${d}T${time.replace(":", "")}00`, "DURATION:PT10M", "RRULE:FREQ=DAILY", `SUMMARY:${title}`, "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Dayrise//EN", ...ev("morning", c.morning, "Plan the day"), ...ev("evening", c.evening, "Evening reflection"), "END:VCALENDAR", ""].join("\r\n");
}
const hourOptions = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>);

function SyncSection() {
  useStore();
  const s = useSync(), n = pendingCount(), refused = Object.keys(s.refused).length, [busy, setBusy] = useState(false);
  if (s.status === "off") return (
    <><h3>Sync</h3><p className="hint">{!s.missing || s.missing.length === 3 ? "Not set up, so this browser holds the only copy. The README explains how to connect a database." : `Almost there. The server still needs ${s.missing.join(" and ")}. The passcode needs at least 8 characters and the session secret at least 32.`}</p></>
  );
  const text = s.status === "syncing" ? "Syncing…" : s.status === "synced" && !n ? `Up to date${s.at ? `, checked at ${new Date(s.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` : ""}.`
    : `${s.status === "offline" ? "Offline" : s.problem === "no_tables" ? "The database has no tables yet. Run db/schema.sql in Neon’s SQL Editor" : s.status === "error" ? "The database isn’t answering" : "Saved here"}. ${n ? `${plural(n, "change")} saved on this device and waiting to sync.` : "Everything is saved on this device."}`;
  return (
    <><h3>Sync</h3><p role="status">{text}</p>
      {refused > 0 && <p className="hint">{plural(refused, "item")} couldn’t be saved to the database, most likely because of very long notes. Shortening them will fix it.</p>}
      <div className="row"><button type="button" className="btn" disabled={s.status === "syncing"} onClick={() => void syncNow()}>Sync now</button>
        <button type="button" className="btn" disabled={busy} onClick={async () => { setBusy(true); if (!(await lockDevice())) { setBusy(false); toast("Not locked: this device has to finish syncing first."); } }}>Lock this device</button></div>
      <p className="hint">Locking asks you to sign in again and removes the copy stored in this browser.</p></>
  );
}

export function SettingsDialog() {
  const synced = useSync().status !== "off", c = settings(), file = useRef<HTMLInputElement>(null), [pending, setPending] = useState<string | null>(null), [erase, setErase] = useState(false);
  const [reloading, setReloading] = useState(false), [on, setOn] = useState(remindOn), inst = useSyncExternalStore(subscribeInstall, getInstall, getInstall), samples = all("series").filter((s) => s.sample && !s.end);
  const minutes = (k: "work" | "short" | "long", label: string) => <Field label={label}><input type="number" min={1} max={180} defaultValue={c[k]} onBlur={(e) => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 180) set({ [k]: n }); else e.target.value = String(c[k]); }} /></Field>;
  const choose = (v: boolean) => { setRemind(v); setOn(v); };
  const remind = async (v: boolean) => {
    if (!v) { choose(false); void disablePush(); return; }
    if (!("Notification" in window)) return toast(inst.ios && inst.state !== "installed" ? "On iPhone, add Dayrise to your Home Screen first, then turn this on." : "This browser has no notifications. Use the calendar file instead.");
    const p = await Notification.requestPermission();
    if (p !== "granted") return toast("Notifications are blocked for this site. Allow them in the browser’s site settings.");
    choose(true);
    toast((await enablePush()) ? "Reminders are on" : "Reminders are on while Dayrise is open");
  };
  const restore = (mode: "merge" | "replace") => { try { const n = importJSON(pending!, mode); toast(mode === "merge" ? (n ? `Imported ${n} items` : "Already up to date") : "Backup restored"); } catch { toast("That file isn’t a Dayrise backup."); } setPending(null); };
  return (
    <Modal title="Settings" footer={<button type="button" className="btn go" onClick={close}>Close</button>}>
      {inst.state !== "installed" && <section className="empty" style={{ padding: 16 }}><h3>Install Dayrise</h3>{inst.state === "ready" ? <><p>Its own window and icon. Works offline.</p><button type="button" className="btn go" onClick={install}>Install</button></> : <p>{inst.ios ? "In Safari, tap Share, then Add to Home Screen. The installed app keeps its own data, so export a backup here first and import it there, unless sync is on." : "Open the browser menu and choose Install app, or Add to Home screen."}</p>}</section>}
      <section className="group"><Pick name="theme" legend="Appearance" options={[["auto", "Match device"], ["light", "Light"], ["dark", "Dark"]]} value={c.theme} onChange={(theme) => set({ theme })} />
      <Toggle label="Show the Top 3 lane" checked={c.top3} onChange={(top3) => set({ top3 })} />
      <div className="g3"><Field label="Week starts"><select value={c.weekStart} onChange={(e) => set({ weekStart: +e.target.value })}>{[6, 0, 1].map((d) => <option key={d} value={d}>{dayName(d, "long")}</option>)}</select></Field><Field label="Day from"><select value={c.dayFrom} onChange={(e) => set({ dayFrom: +e.target.value, dayTo: Math.max(c.dayTo, +e.target.value + 1) })}>{hourOptions(0, 22)}</select></Field><Field label="Day to"><select value={c.dayTo} onChange={(e) => set({ dayTo: Math.max(+e.target.value, c.dayFrom + 1) })}>{hourOptions(1, 24)}</select></Field></div>
      </section><section className="group"><h3>Profiles</h3>
      <p className="hint">{m.areas().length ? m.areas().map((a) => a.name).join(", ") : "None yet."}</p>
      <div><button type="button" className="btn" onClick={() => open({ type: "areas" })}>Edit profiles</button></div>
      </section><section className="group"><h3>Reminders</h3>
      <Toggle label="Notify me" hint="On this device, also when Dayrise is closed. That needs sync to be set up." checked={on} onChange={remind} />
      {on && <div><button type="button" className="btn" onClick={async () => toast((await testPush()) ? "Test sent" : "Couldn’t send. Check that sync is on and you’re online.")}>Send a test</button></div>}
      <div className="g2"><Field label="Morning plan"><input type="time" required value={c.morning} onChange={(e) => e.target.value && set({ morning: e.target.value })} /></Field><Field label="Evening reflection"><input type="time" required value={c.evening} onChange={(e) => e.target.value && set({ evening: e.target.value })} /></Field></div>
      <div><button type="button" className="btn" onClick={() => download("dayrise-reminders.ics", calendarFile(), "text/calendar")}>Get as calendar file</button><p className="hint" style={{ marginTop: 8 }}>Adds both to your calendar, so they ring even when the app is closed.</p></div>
      </section><section className="group"><h3>Focus timer</h3>
      <div className="g3">{minutes("work", "Focus")}{minutes("short", "Break")}{minutes("long", "Long break")}</div>
      <Toggle label="Chime when time is up" checked={c.sound} onChange={(sound) => set({ sound })} />
      </section><section className="group"><SyncSection /></section>
      <section className="group"><div><button type="button" className="btn" disabled={reloading} onClick={() => { setReloading(true); void reloadApp(); }}>{reloading ? "Reloading…" : "Reload app"}</button><p className="hint" style={{ marginTop: 8 }}>Gets the latest version when the connection is good. Your tasks stay.</p></div></section>
      <section className="group"><h3>Your data</h3>
      <p className="hint">{isPersisted() ? synced ? "Saved in this browser first, then in your database. An export is a separate backup." : "Everything is stored in this browser, on this device. Export now and then as a backup, or to move to another device." : "This browser is blocking storage, so changes last only until you close the page. Export before you leave."}</p>
      <div className="row"><button type="button" className="btn" onClick={() => download(`dayrise-${today()}.json`, serialize(), "application/json")}>Export backup</button><button type="button" className="btn" onClick={() => file.current?.click()}>Import backup</button>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const s = await f.text(); try { if (JSON.parse(s)?.app !== "dayrise") throw 0; setPending(s); } catch { toast("That file isn’t a Dayrise backup."); } }} />
        {samples.length > 0 && <button type="button" className="btn" onClick={() => act(() => { samples.forEach((s) => { all("task").filter((t) => t.series === s.id).forEach((t) => remove(t.id)); remove(s.id); }); }, "Sample tasks removed")}>Remove sample tasks</button>}</div>
      {pending && <div className="empty" style={{ padding: 16 }}><p><b>Import this backup?</b> Merge keeps the newest version of each item. Replace makes {synced ? "every device" : "this device"} match the file.</p><div className="row"><button type="button" className="btn go" onClick={() => restore("merge")}>Merge</button><button type="button" className="btn" onClick={() => restore("replace")}>Replace everything</button><button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button></div></div>}
      {erase ? <div className="empty" style={{ padding: 16 }}><p><b>Erase everything{synced ? " on every device and in the database" : " on this device"}?</b> This can’t be undone. Export a backup first if you might want it.</p><div className="row"><button type="button" className="btn warn" onClick={() => { eraseAll(); close(); }}>Erase everything</button><button type="button" className="btn" onClick={() => setErase(false)}>Keep my data</button></div></div>
        : <button type="button" className="btn warn" style={{ justifySelf: "start" }} onClick={() => setErase(true)}>Erase all data</button>}</section>
      <details className="group"><summary>Why it works this way</summary><ul className="stack small" style={{ paddingTop: 8, gap: 8 }}>
        <li><b>If-then plans.</b> Deciding when and where you’ll act raises follow-through (Gollwitzer and Sheeran, 2006).</li>
        <li><b>Missing one day is fine.</b> A single missed day didn’t harm habit formation, and the median habit took 66 days (Lally and colleagues, 2010).</li>
        <li><b>Seeing progress.</b> Tracking progress makes reaching a goal more likely (Harkin and colleagues, 2016).</li>
        <li><b>Estimates.</b> People underestimate how long tasks take, so the morning plan adds up your day (Buehler, Griffin and Ross, 1994).</li>
        <li><b>Tomorrow’s list.</b> Writing down open tasks at bedtime helped people fall asleep sooner (Scullin and colleagues, 2018).</li></ul></details>
    </Modal>
  );
}

const AREAS = ["Health", "Work", "Home", "Family", "Friends", "Learning", "Money", "Faith", "Creativity"];
const SAMPLES: { title: string; est: number; rule: RuleInput; when: string }[] = [
  { title: "Plan the day", est: 5, rule: { type: "daily" }, when: "every day" },
  { title: "Move for 20 minutes", est: 20, rule: { type: "daily" }, when: "every day" },
  { title: "Clear the inbox", est: 15, rule: { type: "weekdays" }, when: "weekdays" },
  { title: "Tidy one room", est: 25, rule: { type: "weekly", days: [6] }, when: "Saturdays" },
];
export function WelcomeDialog() {
  const [areas, setAreas] = useState<string[]>([]), [picks, setPicks] = useState(SAMPLES.map((s) => s.title));
  const start = (withSamples: boolean) => {
    close();
    act(() => {
      areas.forEach((name, i) => put("area", uid(), { name, color: i % 8, ord: m.newOrd() + i }));
      if (withSamples) SAMPLES.filter((s) => picks.includes(s.title)).forEach((s, i) => put("series", uid(), { title: s.title, est: s.est, ord: m.newOrd() + i, sample: 1, rules: [{ from: today(), ...s.rule }] }));
      set({ since: today() });
    });
  };
  return (
    <Modal title="Welcome to Dayrise" dismissable={false} onSubmit={() => start(true)} footer={<><button type="button" className="btn left" onClick={() => start(false)}>Start empty</button><button className="btn go" data-focus>Start my day</button></>}>
      <p>Each day gets its own board. Put your three most important tasks up top, and watch the water rise as you finish things.</p>
      <Pick name="areas" legend="Which profiles do you want?" hint="Each task can belong to one. Pick a few, or skip this and change them later." multi options={AREAS.map((a) => [a, a])} value={areas} onChange={(a) => setAreas(areas.includes(a) ? areas.filter((x) => x !== a) : [...areas, a])} />
      <fieldset className="f group"><legend style={{ padding: 0, marginBottom: 8 }}>Sample repeating tasks</legend><span className="hint">To show how repeats work. Edit or delete them any time.</span>
        {SAMPLES.map((s) => <Toggle key={s.title} label={<>{s.title} <span className="soft">{s.when}</span></>} checked={picks.includes(s.title)} onChange={(on) => setPicks(on ? [...picks, s.title] : picks.filter((x) => x !== s.title))} />)}</fieldset>
    </Modal>
  );
}

const KEYS = [["N", "New task"], ["A", "Type in the quick-add box"], ["[ and ]", "Previous and next day"], ["T", "Today"], ["C", "Calendar"], ["1 2 3 4", "Today, Habits, Goals, Insights"], ["B, K, M", "Board, time blocks, matrix"], ["Alt + arrows", "Move the selected task"], ["F", "Focus timer"], ["/", "Search"], ["Ctrl or ⌘ + Z", "Undo"]];
export const HelpDialog = () => (
  <Modal title="Keyboard shortcuts" footer={<button type="button" className="btn go" data-focus onClick={close}>Close</button>}>
    <ul>{KEYS.map(([k, d]) => <li key={k} className="row" style={{ justifyContent: "space-between", minHeight: 40 }}><span>{d}</span><kbd>{k}</kbd></li>)}</ul>
    <p className="hint">Quick add understands <b>15m</b>, <b>@14:30</b>, <b>!!</b>, <b>#home</b>, <b>every weekday</b>, <b>every 3 days</b> and <b>every month</b>. Several times, like <b>@8 @14 @20</b>, make a task you tick each time.</p>
  </Modal>
);
