"use client";
import { useState, type ReactNode } from "react";
import { add, dayName, dow, duration, fmt, today } from "@/lib/dates";
import { shortText } from "@/lib/links";
import * as m from "@/lib/model";
import { all } from "@/lib/store";
import { open } from "@/lib/ui";
import { Bar, IconButton, PageHead, pct, plural } from "./ui";

export const MOODS = ["Rough", "Low", "Okay", "Good", "Great"];

/** Per profile: how many tasks were finished and how long the focus timer ran. Tap one for the list. */
function WhatIDid({ week, nav }: { week: string; nav: ReactNode }) {
  const [shown, show] = useState<string | null>(null), groups = m.whatIDid(week);
  return (
    <section className="block did-card" aria-label="What you did">
      <div className="sect"><h2>What you did</h2>{nav}</div>
      {!groups.length && <p className="soft">Nothing finished or timed this week.</p>}
      <ul>{groups.map((g) => { const id = g.area?.id ?? "", isOpen = shown === id; return (
        <li key={id}>
          <button type="button" className="lrow did" aria-expanded={isOpen} onClick={() => show(isOpen ? null : id)}>
            <span><i className="dot" style={{ background: g.area ? m.AREA_COLORS[g.area.color] : "var(--track)" }} />{g.area?.name ?? "None"}</span>
            <span className="num"><b>{plural(g.done, "task")}</b> <span className="soft small">{g.minutes ? duration(g.minutes) : "no time"}</span></span>
          </button>
          {isOpen && <ul className="didlist">{g.items.map((x) => <li key={x.date + x.id}>
            <span className="soft small">{fmt(x.date, { weekday: "short" })}</span><span>{shortText(x.title)}{!x.done && <span className="soft small"> · worked on</span>}</span><span className="num soft small">{x.minutes ? duration(x.minutes) : ""}</span></li>)}</ul>}
        </li>
      ); })}</ul>
    </section>
  );
}

export default function Insights() {
  const [off, setOff] = useState(0), [more, setMore] = useState(10);
  const T = today(), t = m.tally(T), p = t.all ? t.done / t.all : 0, W = add(m.weekOf(T), off * 7), days = Array.from({ length: 7 }, (_, i) => add(W, i)), tallies = days.map(m.tally);
  const max = Math.max(4, ...tallies.map((x) => x.all)), R = 62, C = 2 * Math.PI * R, week = m.weekFacts(m.weekOf(T));
  const habits = m.activeHabits(), streaks = habits.map((b) => ({ b, ...m.streak(b) })).sort((a, b) => b.run - a.run);
  const goals = all("goal").filter((g) => !g.done).map((g) => ({ g, p: m.goalProgress(g).p })).sort((a, b) => b.p - a.p);
  const journal = all("day").filter((d) => d.eve && Object.values(d.eve).some(Boolean)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const line = t.all && p === 1 ? "A full sweep today." : streaks[0]?.run >= 7 ? `${streaks[0].b.name}: ${streaks[0].run} in a row. That’s becoming part of you.` : week.done ? `${plural(week.done, "task")} finished this week.` : "Your first finished task shows up here.";
  const short = { day: "numeric", month: "short" } as const;
  const nav = <div className="row" style={{ gap: 0 }}><IconButton n="left" label="Previous week" onClick={() => setOff(off - 1)} /><span className="small">{fmt(W, short)} to {fmt(add(W, 6), short)}</span><IconButton n="right" label="Next week" disabled={!off} onClick={() => setOff(off + 1)} /></div>;
  return (
    <>
      <PageHead title="Insights" sub={line} />
      <div className="wrap">
        <div className="two-col block">
          <section><h2 style={{ marginBottom: 16 }}>Today</h2>
            <div className="today-ring">
              <svg width="170" height="170" viewBox="0 0 150 150" role="img" aria-label={`${t.done} of ${t.all} tasks done today`}>
                <circle cx="75" cy="75" r={R} fill="none" stroke="var(--track)" strokeWidth="16" />
                {p > 0 && <circle cx="75" cy="75" r={R} fill="none" stroke="var(--act)" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${C * p} ${C}`} transform="rotate(-90 75 75)" />}
                <text x="75" y="86" textAnchor="middle" fill="var(--ink)" style={{ font: "600 32px var(--display)" }}>{pct(p)}</text>
              </svg>
              <div className="stack" style={{ gap: 8, fontSize: "var(--t4)" }}><p><b>{t.done} of {t.all}</b> tasks</p><p><b>{habits.filter((b) => m.isHit(m.markOf(b.id, T))).length} of {habits.filter((b) => m.due(b, T)).length}</b> habits</p><p><b>{duration(m.focusMinutes(T))}</b> focused</p></div>
            </div></section>
          <section>
            <div className="sect"><h2>Tasks by day</h2>{nav}</div>
            <div className="bars" role="img" aria-label={days.map((d, i) => `${fmt(d, { weekday: "long" })}: ${tallies[i].done} of ${tallies[i].all} done`).join(". ")}>{days.map((d, i) => { const x = tallies[i], show = d <= T && x.all > 0; return (
              <div key={d} data-tip={`${fmt(d, { weekday: "long" })}: ${d > T ? `${x.all} planned` : `${x.done} of ${x.all} done`}`}><span className="num">{show && `${x.done}/${x.all}`}</span>{show && <i style={{ height: (x.all / max) * 82 + "%", ["--p" as string]: (x.done / x.all) * 100 + "%" }} />}</div>
            ); })}</div>
            <div className="days">{days.map((d) => <span key={d} style={d === T ? { color: "var(--ink)", fontWeight: 600 } : undefined}>{dayName(dow(d))}</span>)}</div>
            <div className="key"><i style={{ background: "var(--bar)" }} /><span style={{ marginRight: 8 }}>Done</span><i style={{ background: "var(--track)" }} />Planned</div></section>
        </div>
        <WhatIDid week={W} nav={nav} />
        <div className="two-col block">
          <section><h2>Streaks</h2>{streaks.length ? <ul style={{ marginTop: 8 }}>{streaks.map(({ b, run, best }) => <li key={b.id} className="lrow"><span>{b.name}</span><span className="num"><b>{run}</b> <span className="soft small">best {best}</span></span></li>)}</ul> : <p className="soft" style={{ marginTop: 8 }}>Streaks appear once you <a href="#habits">add a habit</a>.</p>}</section>
          <section><h2>Goals</h2>{goals.length ? <ul style={{ marginTop: 8 }}>{goals.map(({ g, p }) => <li key={g.id} className="lrow"><span>{g.title}</span><b className="num">{pct(p)}</b><Bar p={p} label={g.title} /></li>)}</ul> : <p className="soft" style={{ marginTop: 8 }}>Progress appears once you <a href="#goals">set a goal</a>.</p>}</section>
        </div>
        {journal.length > 0 && <section className="block"><h2>Journal</h2>{journal.slice(0, more).map((d) => (
          <article key={d.id} className="entry"><div className="row"><h3>{fmt(d.date, { weekday: "long", day: "numeric", month: "long" })}</h3>{d.eve?.mood ? <span className="soft small">{MOODS[d.eve.mood - 1]}</span> : null}<button type="button" className="link small" onClick={() => open({ type: "reflect", date: d.date })}>Edit</button></div>
            {[d.eve?.win, d.eve?.learn, d.eve?.journal].map((x, i) => x && <p key={i}>{x}</p>)}</article>
        ))}{journal.length > more && <button type="button" className="btn" onClick={() => setMore(more + 20)}>Show older entries</button>}</section>}
      </div>
    </>
  );
}
