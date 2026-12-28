"use client";
import { motion } from "motion/react";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { add, between, clock, duration, fmt, fromHM, nowMin, today } from "@/lib/dates";
import { changeStatus, tickTime, dropTask, markHabit } from "@/lib/actions";
import { findUrls, shortText } from "@/lib/links";
import * as m from "@/lib/model";
import { get, settings } from "@/lib/store";
import { act, go, goDate, open, setUI, toast } from "@/lib/ui";
import { startFocus } from "@/lib/focus";
import type { Habit, RuleInput, Task } from "@/lib/types";
import { Check, Icon, IconButton, Links, Pill, plural, SPRING, useSlide, useUI } from "./ui";
import { dropping, HOUR } from "./useDrag";
import { About } from "./About";
import { getInstall } from "./usePWA";

const PRI = ["", "Low", "Medium", "High"];
export const AreaName = ({ id }: { id?: string }) => {
  const a = get("area", id);
  return a ? <span><i className="dot" style={{ background: m.AREA_COLORS[a.color] }} />{a.name}</span> : null;
};

/** Alt+arrows do what dragging does. */
function moveByKey(e: KeyboardEvent, t: Task) {
  if (!e.altKey || !e.key.startsWith("Arrow")) return;
  e.preventDefault();
  const list = e.currentTarget.closest("[data-drop]") as HTMLElement | null, zone = list?.dataset.drop;
  if (!zone) return;
  const zones = [...document.querySelectorAll<HTMLElement>("#view [data-drop]")].map((z) => z.dataset.drop!), i = zones.indexOf(zone);
  const ids = (z: string) => [...document.querySelectorAll<HTMLElement>(`#view [data-drop="${z}"] [data-card]`)].map((c) => c.dataset.card!);
  if (zone === "time") {
    if (t.at === undefined) return;
    const step = { ArrowUp: -15, ArrowDown: 15 }[e.key];
    if (step) dropTask(t.id, "time", { minutes: Math.min(1425, Math.max(0, t.at + step)), visible: [] });
    else if (e.key === "ArrowLeft") dropTask(t.id, "unsched", { visible: ids("unsched") });
    return;
  }
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    const l = ids(zone), at = l.indexOf(t.id), up = e.key === "ArrowUp";
    if (up ? at > 0 : at < l.length - 1) dropTask(t.id, zone, { before: up ? l[at - 1] : l[at + 2], visible: l });
    return;
  }
  const to = zones[i + (e.key === "ArrowRight" ? 1 : -1)];
  if (to === "time") dropTask(t.id, "time", { minutes: settings().dayFrom * 60 + 120, visible: [] });
  else if (to) dropTask(t.id, to, { visible: ids(to) });
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(t.id)}"] .t`)?.focus());
}

export function Card({ t }: { t: Task }) {
  const goal = get("goal", t.goal), steps = t.subs?.length ?? 0, text = [t.title, t.notes, ...(t.subs ?? []).map((s) => s.t)].join("\n"), urls = findUrls(text).length, { board, date } = useUI();
  const meta: ReactNode[] = [];
  if (t.status === "doing" && t.top && settings().top3) meta.push(<b key="s">In progress</b>);
  if (t.at !== undefined && !t.times?.length) meta.push(<span key="at"><Icon n="clock" />{clock(t.at)}</span>);
  if (t.est) meta.push(<span key="est">{duration(t.est)}</span>);
  if (t.pri) meta.push(<span key="pri" className={t.pri === 3 ? "hi" : ""}>{PRI[t.pri]}</span>);
  if (steps) meta.push(<span key="sub">{t.subs!.filter((s) => s.d).length} of {steps} steps</span>);
  if (t.series) meta.push(<span key="rep" title="Repeats"><Icon n="loop" /><span className="sr">Repeats</span></span>);
  if (get("area", t.area)) meta.push(<AreaName key="area" id={t.area} />);
  if (t.tag) meta.push(<span key="tag">#{t.tag}</span>);
  if (goal) meta.push(<span key="goal"><Icon n="flag" />{goal.title}</span>);
  if ((t.rolled ?? 0) > 1 && t.status !== "done") meta.push(<span key="roll">Moved a few times. Smaller first step?</span>);
  // The id holds the view and day, so a card travels within one board but never between boards.
  return (
    <motion.li layoutId={board + date + t.id} layout="position" transition={dropping ? { duration: 0 } : SPRING} className={`card ${t.status === "done" ? "done" : ""} ${t.times?.length || steps || urls ? "tall" : ""}`} data-card={t.id}>
      <Check on={t.status === "done"} label={`Done: ${t.title}`} onChange={(at) => changeStatus(t, t.status === "done" ? "todo" : "done", at)} />
      <button type="button" className="t" onClick={() => open({ type: "task", id: t.id })} onKeyDown={(e) => moveByKey(e, t)}>
        <span>{shortText(t.title)}</span>{meta.length > 0 && <span className="meta">{meta}</span>}
      </button>
      {t.status !== "done" && <button type="button" className="play" aria-label={`Focus on ${t.title}`} title="Start a focus timer" onClick={() => startFocus(t.id)}><Icon n="timer" /></button>}
      <span className="grip" aria-hidden="true"><Icon n="grip" /></span>
      {!!t.times?.length && <div className="doses" role="group" aria-label={`Times for ${t.title}`}>{t.times.map((time) => { const on = t.status === "done" || !!t.ticks?.includes(time); return (
        <button key={time} type="button" className="dose" aria-pressed={on} onClick={(e) => tickTime(t, time, { x: e.clientX, y: e.clientY })}>{on ? "✓ " : ""}{clock(time)}</button>
      ); })}</div>}
      {steps > 0 && <ul className="steps" aria-label={`Steps for ${t.title}`}>{t.subs!.map((s) => <li key={s.id}><label className="ck"><input type="checkbox" checked={!!s.d} onChange={() => act(() => m.tickSub(t.id, s.id))} /><span className={s.d ? "off" : ""}>{shortText(s.t)}</span></label></li>)}</ul>}
      <Links text={text} />
    </motion.li>
  );
}

function Sky({ date }: { date: string }) {
  const T = today(), rel = between(T, date), { done, all } = m.tally(date), p = all ? done / all : 0;
  const plan = m.dayOf(date).plan, eve = m.dayOf(date).eve, focus = m.reviewOf(add(m.weekOf(date), -7))?.focus;
  const name = rel === 0 ? "Today" : rel === 1 ? "Tomorrow" : rel === -1 ? "Yesterday" : fmt(date, { weekday: "long" });
  const [count, say] = !all ? (rel < 0 ? ["Nothing planned", "Nothing was on the board."] : ["Nothing yet", "What would make this a good day?"])
    : [`${done} of ${all} done`, done === all ? (rel === 0 ? "The rest of the day is yours." : "Everything is done.") : rel < 0 ? "" : "The water rises with every task."];
  const title = `${name}, ${fmt(date, { day: "numeric", month: "long", ...(date.slice(0, 4) !== T.slice(0, 4) ? { year: "numeric" } : {}) })}`;
  const aim = plan?.intent ? `Today’s intention: ${plan.intent}` : focus ? `This week’s focus: ${focus}` : "";
  // Drawn twice: dark on the card, and a hidden-from-readers white copy that only shows where there is water.
  const face = (copy: boolean) => (
    <div className="face">
      <div>
        {copy ? <div className="h1">{title}</div> : <h1 className="h1">{title}</h1>}
        {aim && <p className="aim">{aim}</p>}
      </div>
      <p className="count num"><b>{count}</b>{say && <span>{say}</span>}</p>
      <div className="controls"><div className="datenav">
        <IconButton n="left" label="Previous day" title="Previous day ( [ )" onClick={() => goDate(add(date, -1))} />
        <IconButton n="right" label="Next day" title="Next day ( ] )" onClick={() => goDate(add(date, 1))} />
        <IconButton n="cal" label="Pick a date" onClick={() => open({ type: "calendar" })} />
        {rel !== 0 && <button type="button" className="btn" onClick={() => goDate(T)}>Back to today</button>}
      </div>
      <div className="doors">
        {rel >= 0 && <button type="button" className="btn" onClick={() => open({ type: "plan", date })}>Plan the day</button>}
        {rel <= 0 && <button type="button" className="btn" onClick={() => open({ type: "reflect", date })}>{eve ? "Edit reflection" : "Reflect"}</button>}
      </div></div>
    </div>
  );
  // The sun crosses from 6:00 to 20:00 and rests on the horizon outside those hours. Other days show noon.
  const sun = rel === 0 ? Math.min(1, Math.max(0, (nowMin() - 360) / 840)) : 0.5;
  return (
    <header id="sky" style={{ "--level": Math.round(p * 1000) / 10, "--sun": sun } as CSSProperties}>
      <i className="sun" aria-hidden="true" />
      {face(false)}
      <div className="sea" aria-hidden="true" inert>{face(true)}</div>
    </header>
  );
}

/** At most one suggestion at a time, and each can be put away for the day. */
function Prompt({ date }: { date: string }) {
  if (date !== today()) return null;
  const { skip = {}, eve } = m.dayOf(date), c = settings(), left = m.leftovers(), week = m.dueReview(), now = nowMin();
  const bar = (k: string, text: string, button: string, onClick: () => void) => (
    <div className="prompt"><p>{text}</p><button type="button" className="btn" onClick={onClick}>{button}</button>
      <button type="button" className="btn quiet" onClick={() => act(() => m.setDay(date, { skip: { ...skip, [k]: 1 } }))}>Not today</button></div>
  );
  if (left.length && !skip.roll) {
    const from = left.every((t) => t.date === add(date, -1)) ? "yesterday" : "earlier days";
    return bar("roll", `${plural(left.length, "unfinished task")} from ${from}: ${left.slice(0, 3).map((t) => shortText(t.title)).join(", ")}${left.length > 3 ? "…" : ""}`, "Move to today", () => act(() => m.rollOver(left), `Moved ${plural(left.length, "task")} to today`));
  }
  if (week && !skip.review) return bar("review", "Ten minutes to look back on the week and pick a focus for the next one?", "Start weekly review", () => { setUI({ review: week }); go("review"); });
  if (now >= (fromHM(c.evening) ?? 1230) && !eve && !skip.eve) return bar("eve", "Two minutes to note what went well and clear your head for tomorrow?", "Reflect", () => open({ type: "reflect", date }));
  const inst = getInstall();
  if (inst.ios && inst.state !== "installed" && !skip.install) return bar("install", "Add Dayrise to your Home Screen for a full screen app that works offline.", "Show me how", () => open({ type: "settings" }));
  return null;
}

function HabitChip({ b, date }: { b: Habit; date: string }) {
  const mark = m.markOf(b.id, date), s = m.streak(b), future = date > today();
  const sub = mark === "min" ? "Small version. It counts." : mark === "freeze" ? "Frozen, streak kept"
    : mark ? (s.run > 1 ? `${s.run} in a row` : "Done") : s.grace && date === today() ? "One day off is fine. Pick it back up today." : b.cue || (b.min && `Small version: ${b.min}`);
  return (
    <li className={`hab ${mark === "done" ? "on" : mark === "min" ? "min" : mark === "freeze" ? "ice" : ""}`}>
      <button type="button" role="checkbox" aria-checked={m.isHit(mark)} disabled={future}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); markHabit(b.id, date, mark ? undefined : "done", { x: r.x + 25, y: r.y + r.height / 2 }); }}>
        <span className="ring"><Icon n={mark === "freeze" ? "ice" : "check"} /></span><span><b>{b.name}</b>{sub && <small>{sub}</small>}</span>
      </button>
      {!mark && b.min && !future && <button type="button" className="two" title={b.min} onClick={() => markHabit(b.id, date, "min")}>2-min version</button>}
    </li>
  );
}

export function QuickAdd({ onAdd, label, placeholder, id, children }: { onAdd: (s: string) => void; label: string; placeholder: string; id?: string; children?: ReactNode }) {
  const [s, set] = useState("");
  return (
    <form className="quick" onSubmit={(e) => { e.preventDefault(); if (s.trim()) { onAdd(s.trim()); set(""); } }}>
      <input id={id} value={s} onChange={(e) => set(e.target.value)} aria-label={label} placeholder={placeholder} autoComplete="off" enterKeyHint="done" maxLength={300} />
      {children}
      <button className="ib" aria-label={label}><Icon n="plus" /></button>
    </form>
  );
}

function Column({ zone, title, tasks, empty, children }: { zone: string; title: string; tasks: Task[]; empty: string; children?: ReactNode }) {
  return (
    <section className="col" data-drop={zone} aria-label={title}>
      <header><h3>{title}</h3><span className="num">{tasks.length || ""}</span></header>
      <ul className="list">{tasks.length ? tasks.map((t) => <Card key={t.id} t={t} />) : <li className="none">{empty}</li>}</ul>
      {children}
    </section>
  );
}
const ruleText = (r: RuleInput) => ({ daily: "every day", weekdays: "every weekday", weekly: "weekly", custom: "on chosen days", every: `every ${r.every} days`, monthly: "every month", yearly: "every year" })[r.type];
function Board({ date, tasks }: { date: string; tasks: Task[] }) {
  // Follows the board's filter; otherwise the last choice stays for the next task.
  const chosen = useUI().area, filter = get("area", chosen) ? chosen : "", [profile, setProfile] = useState(filter), [was, setWas] = useState(filter);
  if (was !== filter) { setWas(filter); setProfile(filter); }
  const lane = settings().top3, tops = m.tasksOn(date).filter((t) => t.top), rest = tasks.filter((t) => !lane || !t.top);
  const of = (s: string) => rest.filter((t) => t.status === s);
  return (
    <>
      {lane && <section className="top3" data-drop="top" aria-label="Top 3 priorities">
        <div className="sect"><div className="row"><h3>Top 3</h3><About k="top3" /></div><span className="small">{tops.length && tops.every((t) => t.status === "done") ? "The important part is done." : "Do these first"}</span></div>
        <ul className="list" data-dir="x">
          {tasks.filter((t) => t.top).map((t) => <Card key={t.id} t={t} />)}
          {Array.from({ length: Math.max(0, 3 - tops.length) }, (_, i) => (
            <li key={"slot" + i} className={i ? "extra" : ""}><button type="button" className="slot" onClick={() => open({ type: "plan", date })}>{i || tops.length ? "Room for one more" : "Drag a task here, or tap to choose"}</button></li>
          ))}
        </ul>
      </section>}
      <div className="cols">
        <Column zone="todo" title="To do" tasks={of("todo")} empty={tasks.length ? "All picked up." : "Add your first task below."}>
          <QuickAdd id="quick" label="Add a task" placeholder="Call Sam 15m @14:30 !" onAdd={(s) => {
            const o = m.parseQuick(s), into = o.area ?? (get("area", profile)?.id);
            act(() => m.createTask(date, { ...o, area: into }));
            const hidden = filter && into !== filter ? `Added to ${get("area", into)?.name ?? "no profile"}` : "";
            const repeats = o.rule ? `Repeats ${ruleText(o.rule)}` : "";
            if (hidden || repeats) toast([hidden, repeats].filter(Boolean).join(". "), { undo: true });
          }}>
            {m.areas().length > 0 && <select aria-label="Profile for the new task" value={get("area", profile) ? profile : ""} onChange={(e) => setProfile(e.target.value)}><option value="">No profile</option>{m.areas().map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
          </QuickAdd>
        </Column>
        <Column zone="doing" title="In progress" tasks={of("doing")} empty="Drag here what you’re working on." />
        <Column zone="done" title="Done" tasks={of("done")} empty="Finished tasks land here." />
      </div>
    </>
  );
}

const QUADS = [["11", "Do first", "Urgent and important"], ["01", "Schedule", "Important, not urgent. Goals live here."], ["10", "Hand off or batch", "Urgent, not important"], ["00", "Let go", "Neither. Is it worth keeping?"]];
const unsorted = (t: Task) => t.urgent === undefined && t.imp === undefined;
const Matrix = ({ tasks }: { tasks: Task[] }) => (
  <div className="matrix">{tasks.some(unsorted) && <div className="tray"><Column zone="unsorted" title="Not sorted yet" tasks={tasks.filter(unsorted)} empty=""><p className="hint" style={{ padding: "8px 0 0" }}>Drag each one where it belongs.</p></Column></div>}{QUADS.map(([q, title, sub]) => (
    <section key={q} className="quad" data-drop={"q" + q} aria-label={title}><header><h3>{title}</h3><p className="small soft">{sub}</p></header>
      <ul className="list">{tasks.filter((t) => !unsorted(t) && +!!t.urgent + "" + +!!t.imp === q).map((t) => <Card key={t.id} t={t} />)}</ul></section>
  ))}</div>
);

/** Overlapping blocks share the width. */
function layout(tasks: Task[]) {
  const out: { t: Task; col: number; of: number }[] = [];
  let group: { t: Task; col: number; end: number }[] = [], end = -1;
  const flush = () => { const of = Math.max(1, ...group.map((g) => g.col + 1)); group.forEach((g) => out.push({ t: g.t, col: g.col, of })); group = []; end = -1; };
  for (const t of tasks) {
    if (t.at! >= end) flush();
    const taken = new Set(group.filter((g) => g.end > t.at!).map((g) => g.col));
    let col = 0; while (taken.has(col)) col++;
    const e = t.at! + Math.max(t.est ?? 30, 28);
    group.push({ t, col, end: e }); end = Math.max(end, e);
  }
  flush();
  return out;
}
function TimeBlocks({ date, tasks }: { date: string; tasks: Task[] }) {
  const c = settings(), on = tasks.flatMap((t) => (t.times?.length ? t.times.map((at) => ({ ...t, at })) : t.at !== undefined ? [t] : [])).sort((a, b) => a.at! - b.at!), off = tasks.filter((t) => t.at === undefined && !t.times?.length && t.status !== "done");
  let from = c.dayFrom, to = Math.max(c.dayTo, from + 1);
  for (const t of on) { from = Math.min(from, Math.floor(t.at! / 60)); to = Math.max(to, Math.min(24, Math.ceil((t.at! + (t.est ?? 30)) / 60))); }
  const y = (min: number) => ((min - from * 60) / 60) * HOUR, total = on.reduce((s, t) => s + (t.est ?? 30), 0), now = nowMin();
  return (
    <div className="time">
      <Column zone="unsched" title="Not scheduled" tasks={off} empty="Everything has a time.">
        <p className="hint" style={{ padding: "8px 0 0" }}>Drag a task onto the day, or pick an hour to add one there.{total > 0 && ` ${duration(total)} blocked.`}</p>
      </Column>
      <div className="tl" data-drop="time" data-from={from} style={{ height: (to - from) * HOUR }}>
        {Array.from({ length: to - from }, (_, i) => (
          <button key={i} type="button" className="hr" style={{ top: i * HOUR }} aria-label={`Add at ${clock((from + i) * 60)}`} onClick={() => open({ type: "task", date, preset: { at: (from + i) * 60 } })}><span>{clock((from + i) * 60)}</span></button>
        ))}
        {layout(on).map(({ t, col, of }) => { const dose = !!t.times?.length, isDone = t.status === "done" || (dose && !!t.ticks?.includes(t.at!)); return (
          <div key={t.id + t.at} className={`blk ${isDone ? "done" : ""}`} data-card={t.id} style={{ top: y(t.at!), height: Math.max(26, ((t.est ?? 30) / 60) * HOUR), left: `${(col / of) * 100}%`, width: `${100 / of}%` }}>
            <button type="button" className="bt" aria-pressed={isDone} aria-label={`Done: ${t.title}${dose ? `, ${clock(t.at!)}` : ""}`} onClick={(e) => (dose ? tickTime(t, t.at!, { x: e.clientX, y: e.clientY }) : changeStatus(t, isDone ? "todo" : "done", { x: e.clientX, y: e.clientY }))}><i><Icon n="check" /></i></button>
            <button type="button" className="t" onClick={() => open({ type: "task", id: t.id })} onKeyDown={(e) => moveByKey(e, t)}>{shortText(t.title)}{(t.est ?? 30) >= 45 && <small>{clock(t.at!)}, {duration(t.est ?? 30)}</small>}</button>
            <span className="grip" aria-hidden="true"><Icon n="grip" /></span>
          </div>
        ); })}
        {date === today() && now >= from * 60 && now <= to * 60 && <div className="now" style={{ top: y(now) }} />}
      </div>
    </div>
  );
}

export default function Today() {
  const ui = useUI(), { date, board } = ui, area = get("area", ui.area) ? ui.area : "", all = m.tasksOn(date), touch = useRef<number[]>([]);
  const habits = m.activeHabits().filter((b) => m.due(b, date) || m.markOf(b.id, date));
  const used = m.areas().filter((a) => a.id === area || all.some((t) => t.area === a.id)), tasks = area ? all.filter((t) => t.area === area) : all;
  const View = { board: Board, time: TimeBlocks, matrix: Matrix }[board], day = useSlide<HTMLDivElement>(date), tab = useSlide<HTMLDivElement>(["board", "time", "matrix"].indexOf(board));
  return (
    <div id="today">
      <div onTouchStart={(e) => { touch.current = [e.touches[0].clientX, e.touches[0].clientY]; }}
        onTouchEnd={(e) => { const [x, y] = touch.current, dx = e.changedTouches[0].clientX - x; if (Math.abs(dx) > 70 && Math.abs(e.changedTouches[0].clientY - y) < 50) goDate(add(date, dx < 0 ? 1 : -1)); }}>
        <Sky date={date} />
      </div>
      <div id="view" ref={day}>
        <Prompt date={date} />
        {habits.length > 0 && <section className="habits" aria-label="Habits"><div className="sect"><h2>Habits</h2><span className="soft num">{habits.filter((b) => m.isHit(m.markOf(b.id, date))).length} of {habits.length}</span></div>
          <ul className="hstrip">{habits.map((b) => <HabitChip key={b.id} b={b} date={date} />)}</ul></section>}
        <div className="bar">
          <div className="row">
            <div className="seg" role="group" aria-label="View">{([["board", "Board"], ["time", "Time blocks"], ["matrix", "Matrix"]] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={board === k} onClick={() => setUI({ board: k })}>{board === k && <Pill id="board" />}{n}</button>)}</div>
            <About k={board} />
          </div>
          <div className="row">
            {(used.length > 1 || area) && <select aria-label="Filter by profile" value={area} onChange={(e) => setUI({ area: e.target.value })}><option value="">All profiles</option>{used.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
            <button type="button" className="btn go desk" title="New task (N)" onClick={() => open({ type: "task", date })}><Icon n="plus" />New task</button>
          </div>
        </div>
        <div ref={tab}><View date={date} tasks={tasks} /></div>
      </div>
    </div>
  );
}
