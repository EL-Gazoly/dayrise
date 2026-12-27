"use client";
import { useState } from "react";
import { add, dayName, dow, fmt, today } from "@/lib/dates";
import { freezeHabit, markHabit } from "@/lib/actions";
import { About } from "./About";
import * as m from "@/lib/model";
import { all } from "@/lib/store";
import { open } from "@/lib/ui";
import type { Habit } from "@/lib/types";
import { Icon, PageHead, pct } from "./ui";

/** GitHub-style year grid. `value` returns a colour token and a description. */
function Heatmap({ label, value }: { label: string; value: (d: string) => [string, string] }) {
  const T = today(), start = add(m.weekOf(T), -52 * 7);
  const cells = [], months = [];
  let month = "", lastCol = -99, cols = 0;
  for (let i = 0; i < 371; i++) {
    const d = add(start, i), col = Math.floor(i / 7);
    if (d > T) break;
    cols = col + 1;
    if (i % 7 === 0 && d.slice(0, 7) !== month) {
      month = d.slice(0, 7);
      if (col - lastCol > 2 && (i || +d.slice(8) < 15)) {
        const name = fmt(d, { month: "short" });
        months.push(<span key={d} style={{ gridColumn: col + 1, justifySelf: col > 48 ? "end" : "start" }}><span className="heatfull">{name}</span><span className="heattiny">{name.slice(0, 1)}</span></span>);
        lastCol = col;
      }
    }
    const [c, tip] = value(d);
    cells.push(<i key={d} style={{ gridColumn: col + 1, gridRow: (i % 7) + 1, background: `var(--${c})` }} data-tip={`${fmt(d, { day: "numeric", month: "short" })}: ${tip}`} />);
  }
  const grid = { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` };
  return (
    <div className="heatbox" tabIndex={0} role="group" aria-label={label}>
      <div className="heatmonths" style={grid} aria-hidden="true">{months}</div>
      <div className="heatgrid" style={grid} role="img" aria-label={label}>{cells}</div>
    </div>
  );
}
const Key = ({ c, children }: { c: string; children: string }) => <><i style={{ background: `var(--${c})` }} /><span style={{ marginRight: 8 }}>{children}</span></>;
const WORD = { done: "done", min: "small version", freeze: "frozen" };

function overall(d: string): [string, string] {
  let due = 0, hit = 0;
  for (const b of all("habit")) {
    const k = m.markOf(b.id, d);
    if (k === "freeze") continue;
    if (k) hit++;
    if (k || m.due(b, d)) due++;
  }
  const r = due ? hit / due : 0;
  return [!hit ? "g0" : r >= 1 ? "g4" : r >= 0.66 ? "g3" : r >= 0.33 ? "g2" : "g1", due ? `${hit} of ${due}` : "nothing due"];
}

function History({ b }: { b: Habit }) {
  const rows = [];
  let month = today().slice(0, 7);
  for (let i = 0; i < 12; i++) {
    const first = month + "-01", last = add(add(first, 32).slice(0, 7) + "-01", -1), r = m.rate(b, first, last);
    if (r.total) rows.push(<tr key={month}><td>{fmt(first, { month: "long", year: "numeric" })}</td><td>{r.done}</td><td>{r.total}</td><td>{pct(r.r!)}</td></tr>);
    month = add(first, -1).slice(0, 7);
  }
  return (
    <div style={{ marginTop: 16 }}>
      <Heatmap label={`${b.name}, last 12 months`} value={(d) => { const k = m.markOf(b.id, d); return [k === "done" ? "g4" : k === "min" ? "g2" : k === "freeze" ? "ice" : "g0", k ? WORD[k] : m.due(b, d) ? "not marked" : "not due"]; }} />
      <div className="key"><Key c="g4">Done</Key><Key c="g2">Small version</Key><Key c="ice">Frozen</Key></div>
      {rows.length > 0 && <table style={{ maxWidth: 520, marginTop: 16 }}><thead><tr><th>Month</th><th>Done</th><th>Due</th><th>Rate</th></tr></thead><tbody>{rows}</tbody></table>}
    </div>
  );
}

function HabitRow({ b }: { b: Habit }) {
  const [history, setHistory] = useState(false), T = today(), week = Array.from({ length: 7 }, (_, i) => add(T, i - 6));
  const s = m.streak(b), last7 = m.rate(b, week[0], T), last30 = m.rate(b, add(T, -29), T), frozen = m.markOf(b.id, T) === "freeze";
  return (
    <article className="habit">
      <div className="topline">
        <div><h3>{b.name}</h3><p className="small soft">{s.grace ? "One day off. Today picks it back up." : `${last7.done} in the last 7 days${last30.r === null ? "" : `, ${pct(last30.r)} over 30 days`}`}</p></div>
        <div className="wk">{week.map((d) => {
          const k = m.markOf(b.id, d);
          return (
            <button key={d} type="button" role="checkbox" aria-checked={m.isHit(k)} className={k === "done" ? "on" : k === "min" ? "min" : k === "freeze" ? "ice" : m.due(b, d) ? "" : "off"}
              aria-label={`${b.name}, ${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${k ? `, ${WORD[k]}` : ""}`}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); markHabit(b.id, d, k ? undefined : "done", { x: r.x + r.width / 2, y: r.bottom - 14 }); }}>
              <span>{dayName(dow(d)).slice(0, 3)}</span><span className="ring"><Icon n={k === "freeze" ? "ice" : "check"} /></span>
            </button>
          );
        })}</div>
        <div className="stats"><div className="stat"><b className="num">{s.run}</b><span className="small soft">streak</span></div><div className="stat"><b className="num">{s.best}</b><span className="small soft">best</span></div></div>
      </div>
      {(b.cue || b.min || (b.if && b.then)) && <p className="recipe">{b.cue && <><b>{b.cue}</b>, I do it. </>}{b.min && <>On a hard day: <b>{b.min}</b>. </>}{b.if && b.then && <>If <b>{b.if}</b>, then <b>{b.then}</b>.</>}</p>}
      <div className="row" style={{ marginTop: 8, gap: 16 }}>
        <button type="button" className="link" aria-expanded={history} onClick={() => setHistory(!history)}>{history ? "Hide history" : "History"}</button>
        <button type="button" className="link" onClick={() => open({ type: "habit", id: b.id })}>Edit</button>
        <button type="button" className="link" onClick={() => freezeHabit(b.id)}>{frozen ? "Unfreeze today" : `Freeze today (${m.freezesLeft(b.id, T)} left this month)`}</button>
      </div>
      {history && <History b={b} />}
    </article>
  );
}

export default function Habits() {
  const list = m.activeHabits();
  return (
    <>
      <PageHead title="Habits" sub={list.length ? "Small and often. Miss a day and nothing breaks; just don’t miss two." : undefined}>
        <About k="streak" />
        <button type="button" className="btn go" onClick={() => open({ type: "habit" })}><Icon n="plus" />New habit</button>
      </PageHead>
      <div className="wrap">
        {!list.length && <div className="empty"><h2>Start with one habit, made tiny</h2><p>Tie it to something you already do, like “after I pour my coffee”. Then shrink it until it takes two minutes. Showing up is what builds the habit; the size can grow later.</p><button type="button" className="btn go" onClick={() => open({ type: "habit" })}>Design your first habit</button></div>}
        {list.length > 0 && <>
          <section className="block"><h2>All habits, last 12 months</h2><Heatmap label="Habit completion by day over 12 months" value={overall} />
            <div className="key">None {["g0", "g1", "g2", "g3", "g4"].map((g) => <i key={g} style={{ background: `var(--${g})` }} />)} All done</div></section>
          <section>{list.map((b) => <HabitRow key={b.id} b={b} />)}</section>
        </>}
      </div>
    </>
  );
}
