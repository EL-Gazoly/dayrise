"use client";
import { useState } from "react";
import { add, between, duration, fmt, today } from "@/lib/dates";
import { shortText } from "@/lib/links";
import * as m from "@/lib/model";
import { all, get, put, uid } from "@/lib/store";
import { act, open, setUI, sparks, toast, go } from "@/lib/ui";
import type { Goal, Milestone, Review as ReviewRec, Wish } from "@/lib/types";
import { Bar, Check, Icon, IconButton, Links, PageHead, pct, Pill, plural, useUI } from "./ui";
import { QuickAdd } from "./Today";
import { About, type AboutKey } from "./About";

const Tabs = ({ at }: { at: string }) => (
  <div className="bar"><nav className="seg" aria-label="Goals section" data-plain>{[["goals", "Goals"], ["life-list", "Life list"], ["review", "Weekly review"]].map(([r, n]) => <a key={r} href={"#" + r} aria-current={at === r ? "page" : undefined}>{at === r && <Pill id="goals" />}{n}</a>)}</nav><About k={at as AboutKey} /></div>
);
/** Saves on blur or Enter, so typing "120" does not record 1 and 12 on the way. */
function NumberInput({ value, label, id, onSave }: { value: number; label?: string; id?: string; onSave: (n: number) => void }) {
  const [s, set] = useState<string | null>(null);
  const save = () => { if (s !== null && s !== "" && Number.isFinite(+s) && +s !== value) onSave(+s); set(null); };
  return <input id={id} type="number" step="any" inputMode="decimal" aria-label={label} value={s ?? value} onChange={(e) => set(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}

function MilestoneRow({ x }: { x: Milestone }) {
  return (
    <li className={`ms ${x.done ? "done" : ""}`}>
      <Check on={!!x.done} label={x.title} onChange={(at) => { act(() => put("ms", x.id, { done: x.done ? undefined : today() })); if (!x.done) sparks(at.x, at.y); }} />
      <button type="button" className="nm" onClick={() => open({ type: "milestone", id: x.id })}>{x.title}{x.due && <span className="small soft"> by {fmt(x.due, { day: "numeric", month: "short" })}</span>}</button>
      {x.target ? <><NumberInput value={x.current ?? 0} label={`Current value, ${x.title}`} onSave={(n) => act(() => put("ms", x.id, { current: n }))} /><span className="small soft">&nbsp;/ {x.target} {x.unit}</span></>
        : m.linksOf("ms", x.id).tasks.length > 0 && <span className="small soft num">{pct(m.milestoneProgress(x))}</span>}
    </li>
  );
}
function GoalCard({ g }: { g: Goal }) {
  const { p, parts } = m.goalProgress(g), l = m.linksOf("goal", g.id), okr = g.format === "okr", left = g.deadline ? between(today(), g.deadline) : null;
  const todo = l.tasks.filter((t) => t.status !== "done"), unit = okr ? "key result" : "milestone";
  const when = g.done ? `Achieved ${fmt(g.done, { day: "numeric", month: "short", year: "numeric" })}` : left === null ? "" : left > 0 ? `${plural(left, "day")} left` : left === 0 ? "Due today" : `Was planned for ${fmt(g.deadline!, { day: "numeric", month: "short" })}. Pick a new date?`;
  return (
    <article className="goal">
      <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}><div className="grow"><h3>{g.title}</h3>{g.why && <p className="small soft" style={{ margin: "4px 0 8px" }}>{shortText(g.why)}</p>}<Links text={g.why} /></div><div style={{ margin: "-8px -8px 0 0" }}><IconButton n="pen" label={`Edit ${g.title}`} onClick={() => open({ type: "goal", id: g.id })} /></div></div>
      <Bar p={p} label={`Progress, ${g.title}`} />
      <div className="row small" style={{ justifyContent: "space-between" }}><b className="num">{pct(p)}</b><span className="soft">{when}</span></div>
      {parts.length > 1 && !g.done && <p className="small soft">Average of {parts.map(([n, v]) => `${n} ${pct(v)}`).join(", ")}</p>}
      {g.target !== undefined && <div className="ms"><label className="nm" htmlFor={"now-" + g.id}>Now at</label><NumberInput id={"now-" + g.id} value={g.current ?? g.from ?? 0} onSave={(n) => act(() => put("goal", g.id, { current: n }))} /><span className="small soft">&nbsp;{g.from ? `from ${g.from} to` : "of"} {g.target} {g.unit}</span></div>}
      <ul style={{ marginTop: 8 }}>{m.milestonesOf(g.id).map((x) => <MilestoneRow key={x.id} x={x} />)}</ul>
      {!g.done && <QuickAdd label={`Add a ${unit}`} placeholder={okr ? "Add a key result, e.g. Run 100 km" : "Add a milestone"} onAdd={(title) => {
        // "Run 100 km" in an OKR becomes a countable key result.
        const n = okr ? /(\d+(?:\.\d+)?)\s*(\p{L}+|%)?/u.exec(title) : null;
        act(() => put("ms", uid(), { goal: g.id, title, ord: m.newOrd(), ...(n && +n[1] > 0 ? { target: +n[1], unit: n[2], current: 0 } : {}) }));
      }} />}
      {l.tasks.length + l.repeats.length + l.habits.length > 0 && <details style={{ marginTop: 8 }}>
        <summary>{[l.tasks.length && plural(l.tasks.length, "task"), l.repeats.length && plural(l.repeats.length, "repeating task"), l.habits.length && plural(l.habits.length, "habit")].filter(Boolean).join(", ")}</summary>
        <ul className="small">{l.habits.map((b) => <li key={b.id}>{b.name}, streak {m.streak(b).run}</li>)}{l.repeats.map((s) => <li key={s.id}>{s.title}, repeats</li>)}{todo.map((t) => <li key={t.id}>{t.title} <span className="soft">{fmt(t.date, { day: "numeric", month: "short" })}</span></li>)}{l.tasks.length > todo.length && <li className="soft">{l.tasks.length - todo.length} finished</li>}</ul>
      </details>}
      <div className="row" style={{ marginTop: 8, gap: 16 }}>
        {!g.done && <><button type="button" className="link" onClick={() => open({ type: "task", date: today(), preset: { goal: g.id, area: g.area } })}>Add linked task</button><button type="button" className="link" onClick={() => open({ type: "habit", goal: g.id })}>Add linked habit</button></>}
        <button type="button" className="link" onClick={() => { act(() => put("goal", g.id, { done: g.done ? undefined : today() })); if (!g.done) toast(`“${g.title}” achieved. Take a moment to enjoy it.`, { win: true, undo: true }); }}>{g.done ? "Reopen" : "Mark achieved"}</button>
      </div>
    </article>
  );
}
export function Goals() {
  const goals = [...all("goal")].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0)), active = goals.filter((g) => !g.done), done = goals.filter((g) => g.done);
  return (
    <>
      <PageHead title="Goals"><button type="button" className="btn" onClick={() => open({ type: "areas" })}>Profiles</button><button type="button" className="btn go" onClick={() => open({ type: "goal" })}><Icon n="plus" />New goal</button></PageHead>
      <div className="wrap"><Tabs at="goals" />
        {!goals.length && <div className="empty"><h2>What do you want to be true a few months from now?</h2><p>Write one goal, why it matters, and two or three milestones. Link tasks and habits to it, and the progress bar moves by itself as you do the daily work.</p><button type="button" className="btn go" onClick={() => open({ type: "goal" })}>Set your first goal</button></div>}
        {[...m.areas(), null].map((a) => {
          const l = active.filter((g) => (a ? g.area === a.id : !get("area", g.area)));
          return l.length > 0 && <section key={a?.id ?? "none"} className="block"><h2 hidden={!a && !active.some((g) => get("area", g.area))}>{a ? <><i className="dot" style={{ background: m.AREA_COLORS[a.color], width: 14, height: 14, marginRight: 8 }} />{a.name}</> : "No profile"}</h2><div className="goals">{l.map((g) => <GoalCard key={g.id} g={g} />)}</div></section>;
        })}
        {done.length > 0 && <section className="block"><h2>Achieved</h2><div className="goals">{done.map((g) => <GoalCard key={g.id} g={g} />)}</div></section>}
      </div>
    </>
  );
}

export const CATEGORIES = ["Places to go", "Things to learn", "Things to make", "Experiences", "People", "Giving back"];
const catOf = (w: Wish) => w.cat || "Anything";
export function LifeList() {
  const list = [...all("wish")].sort((a, b) => +!!a.done - +!!b.done || (a.ord ?? 0) - (b.ord ?? 0)), done = list.filter((w) => w.done).length;
  const cats = [...new Set(list.map(catOf))], [title, setTitle] = useState(""), [cat, setCat] = useState("");
  return (
    <>
      <PageHead title="Things I want to do" sub={list.length ? `${list.length} on the list, ${done} done.` : "No deadlines here. Just the things you’d be glad you did."} />
      <div className="wrap"><Tabs at="life-list" />
        <form className="row block" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); if (!title.trim()) return; act(() => put("wish", uid(), { title: title.trim(), cat: cat.trim() || undefined, ord: m.newOrd() })); setTitle(""); }}>
          <label className="f" style={{ flex: "3 1 240px" }}>I want to<input required maxLength={300} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="f" style={{ flex: "1 1 170px" }}>Category<input list="cats" placeholder="Anything" autoComplete="off" value={cat} onChange={(e) => setCat(e.target.value)} /></label>
          <datalist id="cats">{[...new Set([...cats, ...CATEGORIES])].map((c) => <option key={c} value={c} />)}</datalist>
          <button className="btn go">Add to list</button>
        </form>
        <div className="wishes">{cats.map((c) => <section key={c}><h2 style={{ fontSize: "var(--t4)", marginBottom: 8 }}>{c}</h2><ul>{list.filter((w) => catOf(w) === c).map((w) => (
          <li key={w.id} className={`wish ${w.done ? "done" : ""}`}>
            <Check on={!!w.done} label={w.title} onChange={(at) => { act(() => put("wish", w.id, { done: w.done ? undefined : today() })); if (!w.done) { sparks(at.x, at.y); toast("One for the memory book.", { win: true, undo: true }); } }} />
            <button type="button" className="nm" onClick={() => open({ type: "wish", id: w.id })}>{w.title}{w.done && <span className="small"> {fmt(w.done, { month: "short", year: "numeric" })}</span>}</button>
            {!w.done && <button type="button" className="link small" onClick={() => open({ type: "goal", title: w.title })}>Make it a goal</button>}
          </li>
        ))}</ul></section>)}</div>
      </div>
    </>
  );
}

const QUESTIONS = [["good", "What went well?", "Name the wins, including the small ones."], ["adjust", "What would you adjust?", "What got in the way, and what one change would help?"], ["focus", "What is next week’s focus?", "One sentence. It shows at the top of next week’s boards."]] as const;
export function Review() {
  const ui = useUI(), T = today(), w = ui.review ?? m.dueReview() ?? m.weekOf(T), r = m.reviewOf(w), f = m.weekFacts(w), long = { day: "numeric", month: "long" } as const;
  const past = all("review").filter((x) => x.id !== "w_" + w && (x.good || x.adjust || x.focus)).sort((a, b) => (a.id < b.id ? 1 : -1));
  const wins = Array.from({ length: 7 }, (_, i) => m.tasksOn(add(w, i)).filter((t) => t.status === "done" && (t.top || !t.series))).flat();
  const save = (p: Partial<ReviewRec>) => put("review", "w_" + w, p);
  return (
    <>
      <PageHead title="Weekly review" sub={`${fmt(w, long)} to ${fmt(add(w, 6), long)}`}><IconButton n="left" label="Previous week" onClick={() => setUI({ review: add(w, -7) })} /><IconButton n="right" label="Next week" disabled={add(w, 7) > T} onClick={() => setUI({ review: add(w, 7) })} /></PageHead>
      <div className="wrap"><Tabs at="review" />
        <div className="two-col">
          <section className="stack">{QUESTIONS.map(([k, q, hint]) => <div key={k + w} className="linked"><label className="f">{q}<small>{hint}</small><textarea value={r?.[k] ?? ""} onChange={(e) => save({ [k]: e.target.value })} /></label><Links text={r?.[k]} /></div>)}
            <div className="row"><button type="button" className="btn go" disabled={!!r?.done} style={r?.done ? { opacity: 0.6 } : undefined} onClick={() => { act(() => save({ done: 1 })); toast(r?.focus ? "Review finished. Your focus is set for next week." : "Review finished.", { win: true }); go("today"); }}>{r?.done ? "Review finished" : "Finish review"}</button><span className="soft small">Saves as you type</span></div></section>
          <section><h2>The week in facts</h2>
            <div className="stats" style={{ margin: "16px 0 24px", flexWrap: "wrap", gap: "16px 32px" }}>
              <div className="stat"><b className="num">{f.done}</b><span className="small soft">of {plural(f.all, "task")} done</span></div><div className="stat"><b className="num">{f.habits}</b><span className="small soft">of {f.habitsDue} habit check-offs</span></div><div className="stat"><b className="num">{duration(f.focus)}</b><span className="small soft">focused</span></div></div>
            {wins.length > 0 && <><h3>You finished</h3><ul style={{ marginTop: 8 }}>{wins.slice(0, 12).map((t) => <li key={t.id} style={{ padding: "4px 0" }}>{t.title}</li>)}{wins.length > 12 && <li className="soft">and {wins.length - 12} more</li>}</ul></>}</section>
        </div>
        {past.length > 0 && <section className="block" style={{ marginTop: 40 }}><h2>Earlier reviews</h2>{past.map((x) => <details key={x.id} className="entry"><summary>Week of {fmt(x.id.slice(2), { day: "numeric", month: "long", year: "numeric" })}</summary>{QUESTIONS.map(([k, q]) => x[k] && <p key={k}><b>{q}</b>{"\n"}{x[k]}</p>)}</details>)}</section>}
      </div>
    </>
  );
}
