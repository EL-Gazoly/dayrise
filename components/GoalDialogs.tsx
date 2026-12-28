"use client";
import { About } from "./About";
import { useState } from "react";
import { add, dayName, fromHM, toHM, today, validDate } from "@/lib/dates";
import { remindOn } from "@/lib/push";
import * as m from "@/lib/model";
import { all, get, put, remove, uid } from "@/lib/store";
import { act, close, toast } from "@/lib/ui";
import { weekDays } from "./TaskDialog";
import { CATEGORIES } from "./Goals";
import { When, Field, IconButton, Modal, Pick } from "./ui";

const num = (s: string) => (s.trim() === "" || !Number.isFinite(+s) ? undefined : +s);
const str = (n?: number) => (n === undefined ? "" : String(n));
const Foot = ({ onDelete, save }: { onDelete?: () => void; save: string }) => <>{onDelete && <button type="button" className="btn warn left" onClick={onDelete}>Delete</button>}<button type="button" className="btn" onClick={close}>Cancel</button><button className="btn go">{save}</button></>;

export function HabitDialog({ id, goal: preset }: { id?: string; goal?: string }) {
  const b = get("habit", id), [f, set] = useState({ name: b?.name ?? "", cue: b?.cue ?? "", min: b?.min ?? "", if: b?.if ?? "", then: b?.then ?? "", days: b?.days ?? [0, 1, 2, 3, 4, 5, 6], goal: b?.goal ?? preset ?? "", bell: toHM(b?.bell) });
  const up = (p: Partial<typeof f>) => set({ ...f, ...p }), others = m.activeHabits().filter((x) => x.id !== id), goals = all("goal").filter((g) => !g.done || g.id === f.goal);
  const save = () => {
    if (!f.name.trim()) return;
    if (!f.days.length) return toast("Pick at least one day.");
    const c = { name: f.name.trim(), cue: f.cue.trim() || undefined, min: f.min.trim() || undefined, if: f.if.trim() || undefined, then: f.then.trim() || undefined, days: f.days, goal: f.goal || undefined, bell: fromHM(f.bell) };
    if (f.bell && fromHM(f.bell) !== b?.bell && !remindOn()) setTimeout(() => toast("Turn on “Notify me” in Settings to get this reminder."), 0);
    close(); act(() => put("habit", b?.id ?? uid(), b ? c : { ...c, start: today(), ord: m.newOrd() }), b ? "Saved" : "Habit added. It’s on today’s board.");
  };
  return (
    <Modal title={b ? "Edit habit" : "Design a habit"} onSubmit={save} footer={<Foot save={b ? "Save" : "Add habit"} onDelete={b && (() => { close(); act(() => remove(b.id), "Habit deleted"); })} />}>
      <Field label="Habit"><input data-focus required maxLength={120} autoComplete="off" placeholder="Read" value={f.name} onChange={(e) => up({ name: e.target.value })} /></Field>
      <Field label="When will it happen?" hint="Stack it on something you already do. The old habit becomes the reminder."><input autoComplete="off" maxLength={200} placeholder="After I pour my coffee" value={f.cue} onChange={(e) => up({ cue: e.target.value })} /></Field>
      <About k="stack" text />
      {others.length > 0 && <div className="pick" role="group" aria-label="Stack on another habit">{others.slice(0, 5).map((x) => <button key={x.id} type="button" className="btn" onClick={() => up({ cue: `After ${x.name}` })}>After {x.name}</button>)}</div>}
      <Field label="Two-minute version" hint="So small you can do it on your worst day. It keeps the streak."><input autoComplete="off" maxLength={200} placeholder="Read one page" value={f.min} onChange={(e) => up({ min: e.target.value })} /></Field>
      <About k="twomin" text />
      <fieldset className="f group"><legend style={{ padding: 0, marginBottom: 8 }}>Plan for the obstacle</legend><span className="hint">Deciding ahead what you’ll do makes it far more likely you’ll follow through.</span><div className="g2"><Field label="If"><input autoComplete="off" maxLength={200} placeholder="I’m too tired" value={f.if} onChange={(e) => up({ if: e.target.value })} /></Field><Field label="Then I will"><input autoComplete="off" maxLength={200} placeholder="read in bed" value={f.then} onChange={(e) => up({ then: e.target.value })} /></Field></div></fieldset>
      <About k="ifthen" text />
      <Pick name="hdays" legend="On these days" multi options={weekDays().map((d) => [d, dayName(d), dayName(d, "long")])} value={f.days} onChange={(d) => up({ days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })} />
      <Field label="Remind me" hint="On its days, until you tick it."><When none="No reminder" type="time" value={f.bell} onChange={(e) => up({ bell: e.target.value })} /></Field>
      {goals.length > 0 && <Field label="Supports goal"><select value={f.goal} onChange={(e) => up({ goal: e.target.value })}><option value="">None</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select></Field>}
    </Modal>
  );
}

export function GoalDialog({ id, title }: { id?: string; title?: string }) {
  const g = get("goal", id);
  const [f, set] = useState({ title: g?.title ?? title ?? "", area: g?.area ?? "", why: g?.why ?? "", format: g?.format ?? "smart" as const, first: "", deadline: g?.deadline ?? "", from: str(g?.from), target: str(g?.target), current: str(g?.current), unit: g?.unit ?? "", newArea: "" });
  const up = (p: Partial<typeof f> | { format: "smart" | "okr" }) => set({ ...f, ...p } as typeof f), okr = (f.format as string) === "okr";
  const save = () => {
    if (!f.title.trim()) return;
    close();
    act(() => {
      const gid = g?.id ?? uid();
      let area = f.area || undefined;
      if (f.area === "+") { area = undefined; if (f.newArea.trim()) { area = uid(); put("area", area, { name: f.newArea.trim(), color: m.areas().length % 8, ord: m.newOrd() }); } }
      const measure = okr ? {} : { from: num(f.from), target: num(f.target), current: num(f.target) === undefined ? undefined : num(f.current) ?? num(f.from), unit: f.unit.trim() || undefined };
      put("goal", gid, { title: f.title.trim(), area, why: f.why.trim() || undefined, format: f.format, deadline: validDate(f.deadline) ? f.deadline : undefined, ...(okr ? { from: undefined, target: undefined, current: undefined, unit: undefined } : measure), ...(g ? {} : { start: today(), ord: m.newOrd() }) });
      if (f.first.trim()) m.createTask(today(), { ...m.parseQuick(f.first), goal: gid, area });
    }, g ? "Saved" : f.first.trim() ? "Goal set. The first step is on today’s board." : "Goal set");
  };
  return (
    <Modal title={g ? "Edit goal" : "New goal"} onSubmit={save} footer={<Foot save={g ? "Save" : "Set goal"} onDelete={g && (() => { close(); act(() => { m.milestonesOf(g.id).forEach((x) => remove(x.id)); remove(g.id); }, "Goal deleted. Its tasks and habits are kept."); })} />}>
      <Pick name="format" legend="Format" hint={okr ? "An ambitious objective, measured by key results you can count." : "One specific outcome with a number, a date and milestones."} options={[["smart", "SMART"], ["okr", "OKR"]]} value={f.format as "smart" | "okr"} onChange={(v) => up({ format: v })} />
      <About k={okr ? "okr" : "smart"} text />
      <Field label={okr ? "Objective" : "Goal"}><input data-focus required maxLength={200} autoComplete="off" placeholder={okr ? "Feel strong and rested" : "Run a 10K without stopping"} value={f.title} onChange={(e) => up({ title: e.target.value })} /></Field>
      <Field label="Why it matters" hint="You’ll read this on the days you don’t feel like it."><textarea style={{ minHeight: 64 }} value={f.why} onChange={(e) => up({ why: e.target.value })} /></Field>
      <div className="g2"><Field label="Profile"><select value={f.area} onChange={(e) => up({ area: e.target.value })}><option value="">None</option>{m.areas().map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="+">Add a profile…</option></select></Field><Field label="Deadline"><When none="No date set" type="date" value={f.deadline} onChange={(e) => up({ deadline: e.target.value })} /></Field></div>
      {f.area === "+" && <Field label="New profile name"><input maxLength={40} value={f.newArea} onChange={(e) => up({ newArea: e.target.value })} /></Field>}
      <div className="pick" role="group" aria-label="Deadline shortcuts">{([["30 days", 30], ["90 days", 90], ["6 months", 182]] as const).map(([n, d]) => <button key={n} type="button" className="btn" onClick={() => up({ deadline: add(today(), d) })}>{n}</button>)}</div>
      {!okr && <fieldset className="f group"><legend style={{ padding: 0, marginBottom: 8 }}>Measure (optional)</legend><div className="g3"><Field label="Start"><input type="number" step="any" value={f.from} onChange={(e) => up({ from: e.target.value })} /></Field><Field label="Target"><input type="number" step="any" value={f.target} onChange={(e) => up({ target: e.target.value })} /></Field><Field label="Unit"><input maxLength={20} placeholder="km" value={f.unit} onChange={(e) => up({ unit: e.target.value })} /></Field></div></fieldset>}
      {!g && <Field label="First small step" hint="Goes on today’s board, linked to this goal."><input autoComplete="off" value={f.first} onChange={(e) => up({ first: e.target.value })} /></Field>}
    </Modal>
  );
}

export function MilestoneDialog({ id }: { id: string }) {
  const x = get("ms", id), [f, set] = useState({ title: x?.title ?? "", due: x?.due ?? "", target: str(x?.target), unit: x?.unit ?? "" });
  if (!x) return null;
  return (
    <Modal title="Edit milestone" footer={<Foot save="Save" onDelete={() => { close(); act(() => remove(id), "Milestone deleted"); }} />}
      onSubmit={() => { if (!f.title.trim()) return; close(); act(() => put("ms", id, { title: f.title.trim(), due: validDate(f.due) ? f.due : undefined, target: num(f.target) || undefined, unit: f.unit.trim() || undefined })); }}>
      <Field label="Milestone"><input data-focus required maxLength={200} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field>
      <Field label="Due"><When none="No date set" type="date" value={f.due} onChange={(e) => set({ ...f, due: e.target.value })} /></Field>
      <div className="g2"><Field label="Target number"><input type="number" step="any" value={f.target} onChange={(e) => set({ ...f, target: e.target.value })} /></Field><Field label="Unit"><input maxLength={20} value={f.unit} onChange={(e) => set({ ...f, unit: e.target.value })} /></Field></div>
    </Modal>
  );
}
export function WishDialog({ id }: { id: string }) {
  const w = get("wish", id), [f, set] = useState({ title: w?.title ?? "", cat: w?.cat ?? "", note: w?.note ?? "" });
  if (!w) return null;
  return (
    <Modal title="Edit" footer={<Foot save="Save" onDelete={() => { close(); act(() => remove(id), "Removed from the list"); }} />}
      onSubmit={() => { if (!f.title.trim()) return; close(); act(() => put("wish", id, { title: f.title.trim(), cat: f.cat.trim() || undefined, note: f.note.trim() || undefined })); }}>
      <Field label="I want to"><input data-focus required maxLength={300} value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} /></Field>
      <Field label="Category"><input list="cats2" placeholder="Anything" value={f.cat} onChange={(e) => set({ ...f, cat: e.target.value })} /></Field><datalist id="cats2">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      <Field label="Notes"><textarea value={f.note} onChange={(e) => set({ ...f, note: e.target.value })} /></Field>
    </Modal>
  );
}
export function AreasDialog() {
  const [name, setName] = useState(""), list = m.areas();
  const create = () => { if (name.trim()) { act(() => put("area", uid(), { name: name.trim(), color: list.length % 8, ord: m.newOrd() })); setName(""); } };
  return (
    <Modal title="Profiles" onSubmit={create} footer={<button type="button" className="btn go" onClick={close}>Close</button>}>
      <p className="soft">Work, study, health: whatever you want to keep track of. Tasks and goals can belong to one.</p>
      {list.map((a) => <div key={a.id} className="sub">
        <button type="button" className="ib" aria-label={`Change colour of ${a.name}`} title="Change colour" onClick={() => act(() => put("area", a.id, { color: (a.color + 1) % 8 }))}><i className="dot" style={{ width: 20, height: 20, background: m.AREA_COLORS[a.color] }} /></button>
        <input aria-label="Profile name" defaultValue={a.name} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.name) act(() => put("area", a.id, { name: v })); }} />
        <IconButton n="x" label={`Delete ${a.name}`} onClick={() => act(() => remove(a.id), "Profile deleted. Its goals and tasks are kept.")} /></div>)}
      <div className="sub"><input data-focus aria-label="New profile" placeholder="Add a profile, e.g. Work" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Add</button></div>
    </Modal>
  );
}
