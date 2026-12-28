"use client";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { add, today } from "@/lib/dates";
import { ensureFocus, restoreFocus } from "@/lib/focus";
import { all, connect, load, settings } from "@/lib/store";
import { openApp, watch } from "@/lib/sync";
import { SKY } from "@/lib/theme";
import { getUI, go, goDate, initDate, open, ROUTES, setUI, undoLast, type DialogState, type Route } from "@/lib/ui";
import { AboutDialog } from "./About";
import { CalendarDialog, FocusDialog, FocusPill, PlanDialog, ReflectDialog, SearchDialog } from "./DayDialogs";
import { AreasDialog, GoalDialog, HabitDialog, MilestoneDialog, WishDialog } from "./GoalDialogs";
import { Goals, LifeList, Review } from "./Goals";
import Habits from "./Habits";
import Insights from "./Insights";
import { HelpDialog, SettingsDialog, WelcomeDialog } from "./Settings";
import Lock from "./Lock";
import TaskDialog from "./TaskDialog";
import Today from "./Today";
import { Icon, Pill, Toasts, useSlide, useStore, useSync, useTips, useUI } from "./ui";
import { useDrag } from "./useDrag";
import { usePWA } from "./usePWA";

const VIEWS: Record<Route, () => React.ReactNode> = { today: Today, habits: Habits, goals: Goals, "life-list": LifeList, review: Review, insights: Insights };
const NAV = [["today", "Today", "sun"], ["habits", "Habits", "loop"], ["goals", "Goals", "flag"], ["insights", "Insights", "chart"]] as const;

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement, typing = t.matches("input,textarea,select"), k = e.key.toLowerCase(), { dialog, about, date, route } = getUI();
  if (dialog || about) return;
  if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey && !typing) { e.preventDefault(); return undoLast(); }
  if (e.ctrlKey || e.metaKey || e.altKey || typing) { if (typing && k === "escape") t.blur(); return; }
  const run: Record<string, () => void> = {
    n: () => open({ type: "task", date: route === "today" ? date : today() }), a: () => { go("today"); setUI({ board: "board" }); setTimeout(() => document.getElementById("quick")?.focus(), 60); },
    "[": () => goDate(add(date, -1)), "]": () => goDate(add(date, 1)), t: () => goDate(today()), c: () => open({ type: "calendar" }), "/": () => open({ type: "search" }), "?": () => open({ type: "help" }),
    f: () => { ensureFocus(); open({ type: "focus" }); }, 1: () => go("today"), 2: () => go("habits"), 3: () => go("goals"), 4: () => go("insights"),
    b: () => setUI({ board: "board" }), k: () => setUI({ board: "time" }), m: () => setUI({ board: "matrix" }),
  };
  if (run[k]) { e.preventDefault(); run[k](); }
}

/** Takes its dialog as a prop, so one that is closing keeps showing what it showed. */
function Dialog({ d, date }: { d: DialogState & { key: number }; date: string }) {
  switch (d.type) {
    case "task": return <TaskDialog key={d.key} id={d.id} date={d.date} preset={d.preset} />;
    case "habit": return <HabitDialog key={d.key} id={d.id} goal={d.goal} />;
    case "goal": return <GoalDialog key={d.key} id={d.id} title={d.title} />;
    case "milestone": return <MilestoneDialog key={d.key} id={d.id} />;
    case "wish": return <WishDialog key={d.key} id={d.id} />;
    case "plan": return <PlanDialog key={d.key} date={d.date} />;
    case "reflect": return <ReflectDialog key={d.key} date={d.date} />;
    case "areas": return <AreasDialog key={d.key} />;
    case "calendar": return <CalendarDialog key={d.key} date={date} />;
    case "search": return <SearchDialog key={d.key} />;
    case "settings": return <SettingsDialog key={d.key} />;
    case "focus": return <FocusDialog key={d.key} />;
    case "help": return <HelpDialog key={d.key} />;
    case "welcome": return <WelcomeDialog key={d.key} />;
  }
}

function Shell() {
  useStore(); useDrag(); useTips();
  const { route, date, dialog, about } = useUI(), [, tick] = useState(0), theme = settings().theme, View = VIEWS[route], since = settings().since;
  const trouble = useSync().status === "error", slide = useSlide<HTMLDivElement>(ROUTES.indexOf(route));
  // Re-render each half minute for the "now" line; at midnight, follow the day if today was open.
  useEffect(() => {
    let day = today();
    const step = () => { const T = today(); if (T !== day) { if (getUI().date === day) setUI({ date: T }); day = T; } tick((n) => n + 1); };
    const i = setInterval(step, 30000), show = () => { if (!document.hidden) step(); };
    document.addEventListener("visibilitychange", show); addEventListener("keydown", onKey);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", show); removeEventListener("keydown", onKey); };
  }, []);
  useEffect(() => {
    const read = () => { const r = location.hash.slice(1) as Route; if (getUI().route !== (ROUTES.includes(r) ? r : "today")) scrollTo(0, 0); setUI({ route: ROUTES.includes(r) ? r : "today" }); };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  useEffect(() => { const d = document.documentElement.dataset; if (theme === "auto") delete d.mode; else d.mode = theme;
    // The status bar follows a chosen theme too, not only the phone's.
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = SKY[theme === "auto" ? (m.media.includes("dark") ? "dark" : "light") : theme]; });
  }, [theme]);
  useEffect(() => { if (!since && !all("task").length && !all("series").length && getUI().dialog?.type !== "welcome") open({ type: "welcome" }); }, [since]);
  return (
    <MotionConfig reducedMotion="user">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <div id="app">
        <motion.nav layoutRoot id="nav" aria-label="Main">
          {NAV.map(([r, n, i]) => { const on = route === r || (r === "goals" && (route === "life-list" || route === "review")); return <a key={r} href={"#" + r} aria-current={on ? "page" : undefined} onClick={() => { if (r === "today" && route === "today" && date !== today()) goDate(today()); }}>{on && <Pill id="nav" />}<Icon n={i} />{n}</a>; })}
          <button type="button" className="end desk" onClick={() => open({ type: "search" })}><Icon n="find" />Search</button>
          <button type="button" className={trouble ? "desk alert" : "desk"} aria-label={trouble ? "Settings, sync needs attention" : undefined} onClick={() => open({ type: "settings" })}><Icon n="gear" />Settings</button>
        </motion.nav>
        {/* On a phone these two sit at the top, so the bottom bar keeps to the four places. */}
        <div id="tools">
          <button type="button" className="ib" aria-label="Search" onClick={() => open({ type: "search" })}><Icon n="find" /></button>
          <button type="button" className={trouble ? "ib alert" : "ib"} aria-label={trouble ? "Settings, sync needs attention" : "Settings"} onClick={() => open({ type: "settings" })}><Icon n="gear" /></button>
        </div>
        <main id="main" tabIndex={-1}><div ref={slide}><View /></div></main>
        <button id="fab" type="button" aria-label="New task" onClick={() => open({ type: "task", date: route === "today" ? date : today() })}><Icon n="plus" /></button>
        <FocusPill hidden={dialog?.type === "focus"} />
        <div id="dock" aria-hidden="true">{settings().top3 && <div data-drop="top">Top 3</div>}<div data-drop="todo">To do</div><div data-drop="doing">In progress</div><div data-drop="done">Done</div><div data-drop="tomorrow">Next day</div></div>
      </div>
      <AnimatePresence>{dialog && <Dialog key={dialog.key} d={dialog} date={date} />}</AnimatePresence>
      <AnimatePresence>{about && <AboutDialog key={about} k={about} />}</AnimatePresence><Toasts />
      <div id="live" className="sr" aria-live="assertive" /><div id="tip" hidden />
    </MotionConfig>
  );
}

export default function App() {
  const { phase } = useSync(), ready = phase === "open";
  usePWA(ready);
  useEffect(() => {
    let off = () => {}, dead = false;
    void load().then(() => {
      if (dead) return;
      initDate(); restoreFocus();
      const a = connect(), b = watch();
      off = () => { a(); b(); };
      void openApp();
    });
    return () => { dead = true; off(); };
  }, []);
  return ready ? <Shell /> : <Lock />;
}
