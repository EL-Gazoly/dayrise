"use client";
import { About } from "./About";
import { useEffect, useState, useSyncExternalStore } from "react";
import { add, dayName, duration, fmt, today } from "@/lib/dates";
import { changeStatus } from "@/lib/actions";
import * as focus from "@/lib/focus";
import { shortText } from "@/lib/links";
import * as m from "@/lib/model";
import { all, get, settings } from "@/lib/store";
import { act, close, go, goDate, open, toast } from "@/lib/ui";
import { weekDays } from "./TaskDialog";
import { MOODS } from "./Insights";
import { Field, IconButton, Modal, Pick, plural, useSlide } from "./ui";


export function PlanDialog({ date }: { date: string }) {
  const T = today(), list = m.tasksOn(date).filter((t) => t.status !== "done" || t.top), left = date === T ? m.leftovers() : [], tops = list.filter((t) => t.top), c = settings();
  const [intent, setIntent] = useState(m.dayOf(date).plan?.intent ?? ""), [draft, setDraft] = useState("");
  const mins = list.filter((t) => t.status !== "done").reduce((s, t) => s + (t.est ?? 0), 0), guess = list.filter((t) => !t.est && t.status !== "done").length, room = (c.dayTo - c.dayFrom) * 60;
  const addDraft = () => { if (draft.trim()) { act(() => m.createTask(date, m.parseQuick(draft))); setDraft(""); } };
  return (
    <Modal title={date === T ? "Plan the day" : `Plan ${fmt(date, { weekday: "long" })}`} footer={<button className="btn go">Start the day</button>}
      onSubmit={() => { if (draft.trim()) return addDraft(); close(); act(() => m.setDay(date, { plan: { intent: intent.trim() || undefined } })); }}>
      <About k="plan" text />
      {left.length > 0 && <div className="row"><p className="grow">{plural(left.length, "unfinished task")} from earlier.</p><button type="button" className="btn" onClick={() => act(() => m.rollOver(left))}>Move to today</button></div>}
      <fieldset className="f group"><legend style={{ padding: 0, marginBottom: 8 }}>Which three matter most?</legend><span className="hint">If only these got done, the day would still count. {tops.length} of 3 chosen.</span>
        {list.map((t) => <label key={t.id} className="ck"><input type="checkbox" checked={!!t.top} disabled={!t.top && tops.length >= 3} onChange={() => act(() => m.setTask(t.id, { top: t.top ? undefined : true }))} /><span className="grow">{shortText(t.title)}</span>{t.est ? <span className="soft small">{duration(t.est)}</span> : null}</label>)}
        <div className="sub"><input aria-label="Add a task" placeholder="Add a task" value={draft} onChange={(e) => setDraft(e.target.value)} /><button type="button" className="btn" onClick={addDraft}>Add</button></div></fieldset>
      {mins > 0 && <p className="hint">{duration(mins)} planned{guess ? `, plus ${plural(guess, "task")} without an estimate` : ""}. {mins > room * 0.6 ? "That’s a full day. Things tend to take longer than planned; what could wait?" : "There’s breathing room for the unexpected."}</p>}
      <Field label="Today’s intention" hint="One sentence. When and where will you start?"><input maxLength={200} autoComplete="off" placeholder="After breakfast, I’ll start with the hardest one" value={intent} onChange={(e) => setIntent(e.target.value)} /></Field>
    </Modal>
  );
}

export function ReflectDialog({ date }: { date: string }) {
  const e = m.dayOf(date).eve ?? {}, [f, set] = useState({ win: e.win ?? "", learn: e.learn ?? "", journal: e.journal ?? "", mood: e.mood, next: "" });
  const done = m.tasksOn(date).filter((t) => t.status === "done"), T = today();
  return (
    <Modal title={date === T ? "Evening reflection" : `Reflection, ${fmt(date, { day: "numeric", month: "long" })}`} footer={<><button type="button" className="btn" onClick={close}>Cancel</button><button className="btn go">Save reflection</button></>}
      onSubmit={() => {
        close();
        act(() => {
          m.setDay(date, { eve: { win: f.win.trim() || undefined, learn: f.learn.trim() || undefined, journal: f.journal.trim() || undefined, mood: f.mood } });
          if (f.next.trim()) m.createTask(add(date, 1), { ...m.parseQuick(f.next), top: m.tasksOn(add(date, 1)).filter((t) => t.top).length < 3 });
        });
        toast(f.next.trim() ? "Saved. Tomorrow’s first thing is on the board." : "Saved. Rest well.", { win: true });
      }}>
      <About k="reflect" text />
      {done.length > 0 && <p className="group"><b>You finished:</b> {done.map((t) => shortText(t.title)).join(", ")}.</p>}
      <Pick name="mood" legend="How was the day?" options={MOODS.map((x, i) => [i + 1, x])} value={f.mood} onChange={(mood) => set({ ...f, mood })} />
      <Field label="What went well?"><textarea data-focus value={f.win} onChange={(x) => set({ ...f, win: x.target.value })} /></Field>
      <Field label="What would make tomorrow easier?"><textarea value={f.learn} onChange={(x) => set({ ...f, learn: x.target.value })} /></Field>
      <Field label="Journal"><textarea value={f.journal} onChange={(x) => set({ ...f, journal: x.target.value })} /></Field>
      {date === T && <Field label="Tomorrow’s first thing" hint="Writing it down helps your mind let go of it tonight."><input autoComplete="off" value={f.next} onChange={(x) => set({ ...f, next: x.target.value })} /></Field>}
    </Modal>
  );
}

export function CalendarDialog({ date }: { date: string }) {
  const [month, setMonth] = useState(date.slice(0, 7) + "-01"), T = today(), start = m.weekOf(month), next = add(month, 32).slice(0, 7) + "-01";
  const cells = Array.from({ length: 42 }, (_, i) => add(start, i)).filter((_, i, l) => i < 35 || l[35] < next), slide = useSlide<HTMLDivElement>(month);
  const pick = (d: string) => { close(); goDate(d); };
  return (
    <Modal title={fmt(month, { month: "long", year: "numeric" })} footer={<button type="button" className="btn" onClick={() => pick(T)}>Go to today</button>}>
      <div className="row" style={{ justifyContent: "space-between" }}><IconButton n="left" label="Previous month" onClick={() => setMonth(add(month, -1).slice(0, 7) + "-01")} /><label className="f" style={{ flex: "0 1 190px" }}><span className="sr">Jump to date</span><input type="date" value={date} onChange={(e) => { if (/^[12]\d{3}-/.test(e.target.value)) setMonth(e.target.value.slice(0, 7) + "-01"); }} /></label><IconButton n="right" label="Next month" onClick={() => setMonth(next)} /></div>
      <div className="month" ref={slide}>{weekDays().map((d) => <span key={d} className="small soft">{dayName(d)}</span>)}{cells.map((d) => {
        if (d.slice(0, 7) !== month.slice(0, 7)) return <span key={d} />;
        const t = m.tally(d);
        return <button key={d} type="button" className={`${d === T ? "t0" : ""} ${d === date ? "sel" : ""} ${t.all ? "has" : ""} ${t.all && t.done === t.all ? "alld" : ""}`} aria-current={d === date ? "date" : undefined} aria-label={`${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${t.all ? `, ${t.done} of ${t.all} done` : ""}`} onClick={() => pick(d)}>{+d.slice(8)}</button>;
      })}</div>
    </Modal>
  );
}

export function SearchDialog() {
  const [q, setQ] = useState(""), s = q.trim().toLowerCase(), hit = (...x: (string | undefined)[]) => x.some((v) => v?.toLowerCase().includes(s));
  const out: { k: string; title: string; sub: string; go: () => void }[] = [];
  if (s) {
    for (const t of all("task")) { const x = m.taskById(t.id)!; if (hit(x.title, x.notes, x.tag)) out.push({ k: t.id, title: x.title, sub: `${t.status === "done" ? "Done" : "Task"}, ${fmt(t.date, { day: "numeric", month: "short", year: "numeric" })}`, go: () => { goDate(t.date); open({ type: "task", id: t.id }); } }); }
    for (const x of all("series")) if ((!x.end || x.end >= today()) && hit(x.title, x.notes, x.tag)) out.push({ k: x.id, title: x.title, sub: "Repeating task", go: () => { const T = today(), near = Array.from({ length: 366 }, (_, i) => add(T, i)).find((d) => m.occurs(x, d)) ?? Array.from({ length: 366 }, (_, i) => add(T, -i)).find((d) => m.occurs(x, d)); goDate(near ?? T); } });
    for (const g of all("goal")) if (hit(g.title, g.why)) out.push({ k: g.id, title: g.title, sub: "Goal", go: () => go("goals") });
    for (const b of all("habit")) if (hit(b.name)) out.push({ k: b.id, title: b.name, sub: "Habit", go: () => go("habits") });
    for (const w of all("wish")) if (hit(w.title, w.note)) out.push({ k: w.id, title: w.title, sub: "Life list", go: () => go("life-list") });
    for (const d of all("day")) if (hit(d.eve?.win, d.eve?.learn, d.eve?.journal)) out.push({ k: d.id, title: fmt(d.date, { weekday: "long", day: "numeric", month: "long" }), sub: "Journal", go: () => open({ type: "reflect", date: d.date }) });
  }
  const pick = (r: (typeof out)[number]) => { close(); r.go(); };
  return (
    <Modal title="Search" onSubmit={() => out[0] && pick(out[0])}>
      <input data-focus type="search" aria-label="Search everything" placeholder="Tasks, habits, goals, journal" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul>{out.slice(0, 40).map((r) => <li key={r.k}><button type="button" style={{ width: "100%", textAlign: "left", minHeight: 56, borderTop: "1px solid var(--line)", padding: "8px 0" }} onClick={() => pick(r)}><b style={{ fontWeight: 600 }}>{shortText(r.title)}</b><br /><span className="small soft">{r.sub}</span></button></li>)}{s && !out.length && <li className="soft">Nothing matches “{q}”.</li>}</ul>
    </Modal>
  );
}

const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
function useFocusClock() {
  const f = useSyncExternalStore(focus.subscribeFocus, focus.getFocus, () => null), [, tick] = useState(0);
  useEffect(() => { if (!f?.endsAt) return; const i = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(i); }, [f]);
  return f;
}
export function FocusPill({ hidden }: { hidden: boolean }) {
  const f = useFocusClock(), left = f ? focus.remaining(f) : 0, over = !!f?.endsAt && left <= 0;
  useEffect(() => { if (over) focus.finishFocus(); }, [over]);
  useEffect(() => { document.title = f?.endsAt ? `${mmss(left)} ${f.mode === "work" ? "Focus" : "Break"}` : "Dayrise"; });
  if (!f || hidden) return null;
  return <button id="pill" type="button" onClick={() => open({ type: "focus" })} aria-label={`Focus timer, ${mmss(left)} left`}><span>{mmss(left)}</span><span>{f.mode === "break" ? "Break" : m.taskById(f.task ?? "") ? shortText(m.taskById(f.task ?? "")!.title) : "Focus"}{!f.endsAt && ", paused"}</span></button>;
}
export function FocusDialog() {
  const f = useFocusClock(), T = today(), tasks = m.tasksOn(T).filter((t) => t.status !== "done" || t.id === f?.task);
  useEffect(focus.ensureFocus, []);
  const ticking = !!f?.endsAt;
  // A locked iPhone stops the app and its chime, so the screen stays awake while the running clock is in view.
  useEffect(() => {
    if (!ticking) return;
    let lock: WakeLockSentinel | undefined, gone = false;
    const hold = () => { if (!document.hidden) navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { gone = true; document.removeEventListener("visibilitychange", hold); void lock?.release().catch(() => {}); };
  }, [ticking]);
  if (!f) return null;
  const left = focus.remaining(f), task = m.taskById(f.task ?? ""), running = !!f.endsAt, untouched = left === f.minutes * 60000, today_ = f.task ? m.dayOf(T).focus?.[f.task] : 0;
  if (task && !tasks.some((t) => t.id === task.id)) tasks.unshift(task);
  return (
    <Modal title={f.mode === "work" ? "Focus" : "Break"} footer={<><button type="button" className="btn left" onClick={focus.stopFocus}>End session</button><button type="button" className="btn" onClick={close}>Hide</button><button type="button" data-focus className="btn go" onClick={running ? focus.pause : focus.resume}>{running ? "Pause" : untouched ? "Start" : "Resume"}</button></>}>
      <About k="pomodoro" text />
      <p className="clock" role="timer">{mmss(left)}</p>
      <Field label="Working on"><select value={f.task ?? ""} onChange={(e) => focus.setFocusTask(e.target.value || undefined)}><option value="">Nothing in particular</option>{tasks.map((t) => <option key={t.id} value={t.id}>{shortText(t.title)}</option>)}</select></Field>
      {!running && f.mode === "work" && <Pick name="len" legend="Length" options={[...new Set([15, settings().work, 50, 90])].sort((a, b) => a - b).map((n) => [n, `${n} min`])} value={f.minutes} onChange={focus.setMinutes} />}
      <p className="hint">{f.mode === "break" ? "Stand up, look far away, have some water." : `Round ${(f.round % 4) + 1} of 4 before a longer break.${today_ ? ` ${duration(today_)} on this today.` : ""}`}</p>
      {task && task.status !== "done" && <button type="button" className="btn" style={{ justifySelf: "start" }} onClick={() => { focus.stopFocus(); changeStatus(task, "done"); }}>Finish this task</button>}
    </Modal>
  );
}
