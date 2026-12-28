"use client";
import { useState } from "react";
import { dayName, dow, duration, fmt, fromHM, key, toHM, today, validDate } from "@/lib/dates";
import { changeStatus } from "@/lib/actions";
import { getFocus, setFocusTask } from "@/lib/focus";
import * as m from "@/lib/model";
import { remindOn } from "@/lib/push";
import { all, settings, uid } from "@/lib/store";
import { act, close, getUI, toast } from "@/lib/ui";
import type { Content, RuleInput, Status, Sub } from "@/lib/types";
import { When, Field, Icon, IconButton, Modal, Pick, Toggle } from "./ui";

type Repeat = "none" | RuleInput["type"];
export const weekDays = () => Array.from({ length: 7 }, (_, i) => (i + settings().weekStart) % 7);

/** A time in ms as the value of a date-and-time field. */
const localTime = (ms?: number) => (ms ? `${key(new Date(ms))}T${toHM(new Date(ms).getHours() * 60 + new Date(ms).getMinutes())}` : "");
export default function TaskDialog({ id, date: start = today(), preset = {} }: { id?: string; date?: string; preset?: Partial<Content> & { top?: boolean } }) {
  const [t] = useState(() => (id ? m.taskById(id) : undefined)), init = t ?? preset;
  const [title, setTitle] = useState(init.title ?? ""), [date, setDate] = useState(t?.date ?? start), [status, setStatus] = useState<Status>(t?.status ?? "todo");
  const [repeat, setRepeat] = useState<Repeat>(t?.repeat?.type ?? "none"), [days, setDays] = useState<number[]>(t?.repeat?.days?.length ? t.repeat.days : [dow(t?.date ?? start)]);
  const [every, setEvery] = useState(String(t?.repeat?.every ?? 2));
  const [times, setTimes] = useState<string[]>(() => (t?.times ?? []).map((x) => toHM(x)));
  const [end0] = useState(() => (t?.series && all("series").find((s) => s.id === t.series)?.end) || ""), [end, setEnd] = useState(end0);
  // A repeat is reminded at a time of day; a single task at one date and time.
  const [bell, setBell] = useState(() => toHM(t?.bell));
  const [scope, setScope] = useState<"one" | "all">(t && end0 && t.date > end0 ? "one" : "all"), [asking, setAsking] = useState(false);
  const [est, setEst] = useState(init.est ? String(init.est) : ""), [at, setAt] = useState(toHM(init.at)), [pri, setPri] = useState(init.pri ?? 0), [top, setTop] = useState(!!init.top);
  const [area, setArea] = useState(init.area ?? (t ? "" : getUI().area)), [tag, setTag] = useState(init.tag ?? ""), [urgent, setUrgent] = useState(!!init.urgent), [imp, setImp] = useState(!!init.imp);
  const [goal, setGoal] = useState(init.goal ?? ""), [ms, setMs] = useState(init.ms ?? ""), [notes, setNotes] = useState(init.notes ?? ""), [remind, setRemind] = useState(() => localTime(t?.remindAt)), [subs, setSubs] = useState<Sub[]>(init.subs ?? []), [sub, setSub] = useState("");
  const goals = all("goal").filter((g) => !g.done || g.id === goal), milestones = goal ? m.milestonesOf(goal) : [], tags = [...new Set([...all("task"), ...all("series")].map((x) => x.tag).filter(Boolean))] as string[];
  const addSub = () => { if (sub.trim()) { setSubs([...subs, { id: uid(), t: sub.trim() }]); setSub(""); } };
  const oneDay = !!t?.series && scope === "one";

  const pickRepeat = (r: Repeat) => {
    setRepeat(r);
    if (r !== "none" && !bell && remind) setBell(remind.slice(11));
    if (r === "none" && bell && !remind && validDate(date) && new Date(`${date}T${bell}`).getTime() > Date.now()) setRemind(`${date}T${bell}`);
  };
  const pickDate = (d: string) => {
    if (validDate(d) && remind.slice(0, 10) === date) setRemind(d + remind.slice(10));
    setDate(d);
  };
  const save = () => {
    if (!title.trim()) return;
    if (!validDate(date)) return toast("Pick a date first.");
    if (!oneDay && (repeat === "custom" || repeat === "weekly") && !days.length) return toast("Pick at least one day to repeat on.");
    const gap = Math.trunc(+every);
    if (!oneDay && repeat === "every" && !(gap >= 2 && gap <= 365)) return toast("Enter a number of days from 2 to 365.");
    if (!oneDay && repeat !== "none" && end && end !== end0 && end < date) return toast("The end date is before the start.");
    if (repeat === "none" && remind && remind !== localTime(t?.remindAt) && new Date(remind).getTime() < Date.now()) return toast("That reminder time has already passed.");
    const steps = sub.trim() ? [...subs, { id: uid(), t: sub.trim() }] : subs;
    const sorted = urgent || imp || init.urgent !== undefined || init.imp !== undefined;
    const doses = [...new Set(times.map(fromHM).filter((x): x is number => x !== undefined))].sort((a, b) => a - b);
    const c: Content = {
      title: title.trim(), notes: notes.trim() || undefined, pri: pri || undefined, est: Math.min(1440, Math.round(+est)) || undefined, at: doses.length ? undefined : fromHM(at), times: doses.length ? doses : undefined, bell: repeat === "none" ? undefined : fromHM(bell), area: area || undefined,
      tag: tag.trim().replace(/^#/, "") || undefined, ...(sorted ? { urgent, imp } : {}), goal: goal || undefined, ms: (milestones.some((x) => x.id === ms) && ms) || undefined, subs: steps.length ? steps : undefined,
    };
    const rule: RuleInput | undefined = repeat === "none" ? undefined : { type: repeat, ...(repeat === "weekly" ? { days: [days[0]] } : repeat === "custom" ? { days: [...days].sort() } : repeat === "every" ? { every: gap } : {}) };
    const full = top && !t?.top && m.tasksOn(date).filter((x) => x.top && x.id !== t?.id).length >= 3, isTop = top && !full;
    // A one-day reminder on a repeat stays as it is until a time of day is chosen.
    const remindAt = repeat === "none" ? (remind === localTime(t?.remindAt) ? t?.remindAt : remind ? new Date(remind).getTime() : undefined) : t?.series && fromHM(bell) === t.bell ? t.remindAt : undefined, changed = remindAt !== t?.remindAt;
    if (((changed && remindAt) || (repeat !== "none" && bell && fromHM(bell) !== t?.bell)) && !remindOn()) setTimeout(() => toast("Turn on “Notify me” in Settings to get this reminder."), 0);
    close();
    if (!t) act(() => m.createTask(date, { ...c, rule, status, top: isTop, remindAt, end: (rule && end) || undefined }), rule ? "Repeating task added" : "Task added");
    else {
      act(() => {
        let tid = t.id;
        // Fields cleared for a single day of a repeat are stored as empty, so the series value does not show through.
        if (oneDay) m.setTask(tid, { ...c, notes: c.notes ?? "", pri: c.pri ?? 0, est: c.est ?? 0, at: c.at ?? -1, times: c.times ?? [], bell: c.bell ?? -1, area: c.area ?? "", tag: c.tag ?? "", goal: c.goal ?? "", ms: c.ms ?? "", subs: c.subs ?? [] });
        else if (t.series) m.editSeries(t, c, rule, end || null);
        else if (rule) {
          m.deleteForDay(t); tid = m.createTask(date, { ...c, rule, ord: t.ord, end: end || undefined });
          m.moveFocus(t.id, tid);
          if (getFocus()?.task === t.id) setFocusTask(tid);
        }
        else m.setTask(tid, { notes: undefined, pri: undefined, est: undefined, at: undefined, times: undefined, bell: undefined, area: undefined, tag: undefined, goal: undefined, ms: undefined, subs: undefined, ...c });
        if (!m.taskById(tid)) return; // the new rule no longer covers this day
        m.retime(tid, date === t.date ? t : { times: t.times, status: "todo" });
        if (date !== t.date && !(rule && !t.series)) {
          m.setTask(tid, repeat === "none" ? { date, remindAt } : { date });
          if (t.series && !oneDay && ["every", "monthly", "yearly"].includes(repeat)) m.restart(t.series, t.date, date);
        }
        if (changed || tid !== t.id) m.setTask(tid, { remindAt }); // one day's copy only
        if (isTop !== !!t.top || tid !== t.id) m.setTask(tid, { top: isTop || undefined });
        if (status === "done" ? false : status !== t.status || tid !== t.id) m.setStatus(tid, status);
        if (status === "done" && tid !== t.id) m.setStatus(tid, "done");
      }, "Saved");
      const now = m.taskById(t.id);
      if (status === "done" && t.status !== "done" && now && now.status !== "done") changeStatus(now, "done");
    }
    if (full) toast("Saved. Top 3 is already full, so it’s in your list.");
  };
  const del = () => { if (!t) return; if (t.series && !asking) return setAsking(true); close(); act(() => m.deleteForDay(t), t.series ? "Removed from this day" : "Task deleted"); };
  const detail = !!(goal || tag || notes || subs.length || urgent || imp);

  return (
    <Modal title={t ? "Edit task" : "New task"} onSubmit={save} footer={asking && t ? (
      <><span className="left" style={{ alignSelf: "center" }}>Remove which?</span><button type="button" className="btn" onClick={del}>Just this day</button><button type="button" className="btn" onClick={() => { close(); act(() => m.stopSeries(t), "Stopped repeating. Earlier days are kept."); }}>This and later days</button></>
    ) : <>{t && <button type="button" className="btn warn left" onClick={del}>Delete</button>}<button type="button" className="btn" onClick={close}>Cancel</button><button className="btn go">{t ? "Save" : "Add task"}</button></>}>
      <input enterKeyHint="done" id="title" className="big" data-focus required maxLength={300} autoComplete="off" aria-label="Title" placeholder="What needs doing?" value={title} onChange={(e) => setTitle(e.target.value)} />
      {t?.series && <Pick name="scope" legend="Change" options={[["all", "This and later days"], ["one", "Just this day"]]} value={scope} onChange={setScope} />}
      <div className="group">
      {m.areas().length > 0 && <Field label="Profile"><select value={area} onChange={(e) => setArea(e.target.value)}><option value="">None</option>{m.areas().map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
      <div className="g2"><Field label="Date"><input type="date" required value={date} onChange={(e) => pickDate(e.target.value)} /></Field>
        <Field label="Repeat"><select disabled={oneDay} value={repeat} onChange={(e) => pickRepeat(e.target.value as Repeat)}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekly">Every week</option><option value="custom">Chosen days of the week</option><option value="every">Every few days</option><option value="monthly">Every month</option><option value="yearly">Every year</option></select></Field></div>
      {(repeat === "custom" || repeat === "weekly") && !oneDay && <Pick name="days" legend={repeat === "weekly" ? "On" : "On these days"} multi={repeat === "custom"} options={weekDays().map((d) => [d, dayName(d), dayName(d, "long")])} value={repeat === "weekly" ? days[0] : days} onChange={(d) => setDays(repeat === "weekly" ? [d] : days.includes(d) ? days.filter((x) => x !== d) : [...days, d])} />}
      {repeat === "every" && !oneDay && <Field label="Days between, counting the first" hint="2 means every other day."><input type="number" min={2} max={365} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} /></Field>}
      {repeat !== "none" && !oneDay && <Field label="Ends on"><When none="Never" type="date" min={validDate(date) && end !== end0 ? date : undefined} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>}
      {validDate(date) && !t && repeat !== "none" && !["every", "monthly", "yearly"].includes(repeat) && !(repeat === "daily" || (repeat === "weekdays" ? dow(date) % 6 : (repeat === "weekly" ? days.slice(0, 1) : days).includes(dow(date)))) && <p className="hint">Not on {fmt(date, { weekday: "long" })}s, so it first appears on the next matching day.</p>}
      <div className="g2"><Field label="Time needed, minutes"><input type="number" min={0} max={1440} inputMode="numeric" placeholder="Not set" value={est} onChange={(e) => setEst(e.target.value)} /></Field>{!times.length && <Field label="Time block, starts at"><When none="No time set" type="time" value={at} onChange={(e) => setAt(e.target.value)} /></Field>}</div>
      <div className="pick" role="group" aria-label="Quick estimates">{[2, 15, 25, 45, 90].map((n) => <button key={n} type="button" className="btn" style={{ padding: "0 16px" }} onClick={() => setEst(String(n))}>{duration(n)}</button>)}</div>
      {+est === 2 && <p className="hint">Two minutes? Doing it now is quicker than tracking it.</p>}
      <fieldset className="f"><legend style={{ padding: 0, marginBottom: 8 }}>Several times a day</legend><span className="hint">For medicine and the like. Each time gets its own alert and tick.</span>
        {times.map((x, i) => <div key={i} className="sub"><input type="time" aria-label={`Time ${i + 1}`} value={x} onChange={(e) => setTimes(times.map((y, j) => (j === i ? e.target.value : y)))} /><IconButton n="x" label={`Remove time ${i + 1}`} onClick={() => setTimes(times.filter((_, j) => j !== i))} /></div>)}
        {times.length < 12 && <button type="button" className="btn" onClick={() => setTimes([...times, ["08:00", "14:00", "20:00"][times.length] ?? "12:00"])}>Add a time</button>}</fieldset>
      {repeat !== "none" ? <Field label="Remind me" hint={(oneDay ? "On this day only." : "On every day it falls on.") + (t?.remindAt ? ` This day also has one on ${fmt(key(new Date(t.remindAt)), { day: "numeric", month: "short" })}, ${localTime(t.remindAt).slice(11)}. Setting a time here replaces it.` : "")}><When none="No reminder" type="time" value={bell} onChange={(e) => setBell(e.target.value)} /></Field> : <Field label="Remind me"><When none="No reminder" type="datetime-local" value={remind} onChange={(e) => setRemind(e.target.value)} /></Field>}
      </div><div className="group">
      <Pick name="pri" legend="Priority" options={[[0, "None"], [1, "Low"], [2, "Medium"], [3, "High"]]} value={pri} onChange={setPri} />
      <Pick name="status" legend="Status" options={[["todo", "To do"], ["doing", "In progress"], ["done", "Done"]]} value={status} onChange={setStatus} />
      <Toggle label="One of today’s Top 3" checked={top} onChange={setTop} />
      </div>
      <details className="group" open={detail || undefined}><summary>Steps, goal and notes</summary><div className="stack" style={{ paddingTop: 8 }}>
        <fieldset className="f"><legend style={{ padding: 0, marginBottom: 8 }}>Steps</legend>
          {subs.map((s, i) => <div key={s.id} className="sub"><input type="checkbox" aria-label={`Done: ${s.t}`} checked={!!s.d} onChange={(e) => setSubs(subs.map((x) => (x.id === s.id ? { ...x, d: e.target.checked || undefined } : x)))} /><input aria-label={`Step ${i + 1}`} value={s.t} onChange={(e) => setSubs(subs.map((x) => (x.id === s.id ? { ...x, t: e.target.value } : x)))} /><IconButton n="x" label={`Remove step ${s.t}`} onClick={() => setSubs(subs.filter((x) => x.id !== s.id))} /></div>)}
          <div className="sub"><input id="newsub" aria-label="Add a step" placeholder="Add a step" value={sub} onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); } }} /><button type="button" className="ib" aria-label="Add step" onClick={addSub}><Icon n="plus" /></button></div></fieldset>
        <fieldset className="f"><legend style={{ padding: 0, marginBottom: 8 }}>Eisenhower matrix</legend><div className="pick"><label><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /><span>Urgent</span></label><label><input type="checkbox" checked={imp} onChange={(e) => setImp(e.target.checked)} /><span>Important</span></label></div></fieldset>
        <Field label="Tag"><input list="tags" autoComplete="off" value={tag} onChange={(e) => setTag(e.target.value)} /></Field><datalist id="tags">{tags.map((x) => <option key={x} value={x} />)}</datalist>
        {goals.length > 0 && <div className="g2"><Field label="Goal"><select value={goal} onChange={(e) => { setGoal(e.target.value); setMs(""); }}><option value="">None</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select></Field>{milestones.length > 0 && <Field label="Milestone"><select value={ms} onChange={(e) => setMs(e.target.value)}><option value="">None</option>{milestones.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>}</div>}
        <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div></details>
    </Modal>
  );
}
