import type { DateKey } from "./dates";

export type Status = "todo" | "doing" | "done";
export type Rule = { from: DateKey; type: "daily" | "weekdays" | "weekly" | "custom" | "every" | "monthly" | "yearly"; days?: number[];
  /** For "every": a day in this many, counted from `from` */
  every?: number };
export type RuleInput = Omit<Rule, "from">;
export type Sub = { id: string; t: string; d?: boolean };

/** Fields a task and its repeating series share. */
export interface Content {
  title: string;
  notes?: string;
  /** 1 low, 2 medium, 3 high */
  pri?: number;
  est?: number;
  area?: string;
  tag?: string;
  subs?: Sub[];
  urgent?: boolean;
  imp?: boolean;
  /** Time block start, minutes from midnight */
  at?: number;
  /** For something done several times a day: each time, minutes from midnight. Replaces `at`. */
  times?: number[];
  /** Reminder on a repeating task: minutes from midnight, on each day it falls on */
  bell?: number;
  goal?: string;
  ms?: string;
  ord?: number;
}

interface Base {
  id: string;
  /** Last change, ms. Newest wins when merging. */
  u: number;
  del?: 1;
  /** "As if never written": used by undo so an untouched repeat goes back to being generated. */
  void?: 1;
}

export interface TaskRec extends Base, Partial<Content> {
  k: "task";
  date: DateKey;
  status: Status;
  series?: string;
  top?: boolean;
  doneAt?: number;
  rolled?: number;
  /** Which of `times` are done on this day */
  ticks?: number[];
  /** "Remind me" time, ms */
  remindAt?: number;
}
export interface Series extends Base, Content {
  k: "series";
  /** Dated rules: the last one starting on or before a date applies, so edits never rewrite history. */
  rules: Rule[];
  end?: DateKey;
  /** The end that was planned, as opposed to the day a repeat was stopped */
  until?: DateKey;
  sample?: 1;
}
export type Mark = "done" | "min" | "freeze";
export interface Habit extends Base {
  k: "habit";
  name: string;
  cue?: string;
  min?: string;
  if?: string;
  then?: string;
  days: number[];
  /** Reminder, minutes from midnight */
  bell?: number;
  start: DateKey;
  end?: DateKey;
  goal?: string;
  ord?: number;
}
/** One habit on one day. Separate records, so ticks made on two devices never overwrite each other. */
export interface HabitMark extends Base { k: "mark"; habit: string; date: DateKey; v?: Mark }
export interface Reflection { win?: string; learn?: string; journal?: string; mood?: number }
export interface Day extends Base {
  k: "day";
  date: DateKey;
  /** Habit marks from before each had its own record. Read only. */
  h?: Record<string, Mark>;
  plan?: { intent?: string };
  eve?: Reflection;
  focus?: Record<string, number>;
  skip?: Record<string, 1>;
}
export interface Area extends Base { k: "area"; name: string; color: number; ord?: number }
export interface Goal extends Base {
  k: "goal";
  title: string;
  area?: string;
  why?: string;
  format: "smart" | "okr";
  first?: string;
  start: DateKey;
  deadline?: DateKey;
  from?: number;
  target?: number;
  current?: number;
  unit?: string;
  done?: DateKey;
  ord?: number;
}
export interface Milestone extends Base {
  k: "ms"; goal: string; title: string; due?: DateKey; done?: DateKey; target?: number; current?: number; unit?: string; ord?: number;
}
export interface Wish extends Base { k: "wish"; title: string; cat?: string; note?: string; done?: DateKey; ord?: number }
export interface Review extends Base { k: "review"; good?: string; adjust?: string; focus?: string; done?: 1 }
export interface Settings extends Base {
  k: "settings";
  theme?: "auto" | "light" | "dark";
  weekStart?: number;
  top3?: boolean;
  dayFrom?: number;
  dayTo?: number;
  work?: number;
  short?: number;
  long?: number;
  sound?: boolean;
  remind?: boolean;
  morning?: string;
  evening?: string;
  since?: DateKey;
}

export interface KindMap {
  task: TaskRec; series: Series; habit: Habit; mark: HabitMark; day: Day; area: Area; goal: Goal; ms: Milestone; wish: Wish; review: Review; settings: Settings;
}
export type Kind = keyof KindMap;
export type Rec = KindMap[Kind];

/** A task as shown on a board: stored, or generated from its series. */
export type Task = Omit<TaskRec, "u" | "title"> & { title: string; repeat?: Rule };
