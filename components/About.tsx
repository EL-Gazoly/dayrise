"use client";
import { setUI } from "@/lib/ui";
import { Icon, Modal } from "./ui";

/** Every method the app is built on: the button's name, the title, what it does for you, and why it works. */
const ABOUT = {
  board: ["Explain this view", "Kanban board",
    "Shows the day as three columns: To do, In progress and Done. You move a task along as you work on it.",
    "You see at a glance what is waiting and what you have started. A short In progress column nudges you to finish one thing before picking up the next."],
  time: ["Explain this view", "Time blocking",
    "Gives a task its own slot in the day, so the plan says when you will do it as well as what.",
    "A list can hold more than a day can. Placing tasks on a clock shows what really fits, protects time for the important ones and saves you deciding what to do next."],
  matrix: ["Explain this view", "Eisenhower matrix",
    "Sorts tasks by two questions: is it urgent, and is it important? Each answer points to do it, schedule it, hand it off or let it go.",
    "Urgent things shout and important things wait. Sorting them apart stops the noise from crowding out the work that moves your goals."],
  top3: ["Explain the three priorities", "Top 3",
    "Holds the three tasks that would make the day worth it. Do these first.",
    "Three is few enough to finish. Choosing them forces you to decide what matters before messages and small jobs decide for you."],
  plan: ["How planning helps", "Daily planning",
    "A few minutes in the morning to pick your Top 3 and write one intention for the day.",
    "Deciding once, while you are fresh, means less dithering later. Saying when and where you will start makes starting much easier."],
  reflect: ["How reflecting helps", "Evening reflection",
    "A short look back: what went well, what got in the way, and what carries over to tomorrow.",
    "You notice progress you would otherwise forget, learn what keeps tripping you up, and stop replaying loose ends at night."],
  pomodoro: ["How focus rounds help", "Pomodoro focus rounds",
    "Runs a timer for one task, then gives you a break. Every fourth break is a longer one.",
    "A short, fixed round is easy to start and easier to protect from distractions. The breaks keep you from wearing out by mid-afternoon."],
  stack: ["Why habit stacking?", "Habit stacking",
    "Ties a new habit to something you already do: after I pour my coffee, I read.",
    "The old routine becomes the reminder, so you don’t have to rely on memory or motivation."],
  twomin: ["Why two minutes?", "The two-minute rule",
    "Gives each habit a tiny version you can manage on your worst day. It still counts.",
    "Showing up is what builds a habit. A small version keeps the chain going, and you can do more once you have begun."],
  ifthen: ["Why an if-then plan?", "If-then plans",
    "You name what could get in the way and decide now what you will do when it does.",
    "In the moment you follow the plan instead of arguing with yourself, so one bad evening is less likely to end the habit."],
  streak: ["Explain streaks and freezes", "Never miss twice",
    "One missed day keeps your streak; two in a row end it. You also get two freezes a month for days off.",
    "Perfect streaks are fragile, and losing one often makes people quit. Room to slip keeps you coming back."],
  goals: ["Explain this section", "Goals linked to daily work",
    "A goal holds its reason, its milestones and the tasks and habits that serve it, and its progress moves as you do them.",
    "A big aim is easy to admire and hard to start. Linking it to today’s actions shows the next step and whether you are getting closer."],
  smart: ["Why a SMART goal?", "SMART goals",
    "Turns a wish into one outcome that is specific, measurable, achievable, relevant and time-bound.",
    "“Get fit” gives you nothing to do on Tuesday. “Run 10K by June” tells you what to practise and when you have made it."],
  okr: ["Why an OKR?", "OKRs",
    "One ambitious objective, with a few key results you can count.",
    "The objective keeps you inspired and the key results keep you honest: you can see how far you have come instead of guessing."],
  "life-list": ["Explain this section", "Life list",
    "A home for things you want to do some day, with no deadline.",
    "Ideas stop getting lost or nagging at you, and when you have room for a new goal you already have good ones to choose from."],
  review: ["Explain this section", "Weekly review",
    "Ten minutes to look back on the week, tidy what is left and pick a focus for the next one.",
    "Daily lists drift. A weekly pause catches what slipped and checks that your busy days still serve your goals."],
};
export type AboutKey = keyof typeof ABOUT;

/** An info icon, or with `text` a written link, that explains one method. */
export function About({ k, text }: { k: AboutKey; text?: boolean }) {
  const name = ABOUT[k][0];
  return (
    <button type="button" className={text ? "link why" : "ib why"} aria-label={text ? undefined : name} title={name} aria-haspopup="dialog" onClick={() => setUI({ about: k })}>
      <Icon n="info" />{text && name}
    </button>
  );
}
export function AboutDialog({ k }: { k: AboutKey }) {
  const [, title, does, why] = ABOUT[k], done = () => setUI({ about: null });
  return (
    <Modal title={title} className="about" onClose={done} footer={<button type="button" className="btn go" data-focus onClick={done}>Got it</button>}>
      <section className="group"><h3>What it does for you</h3><p>{does}</p></section>
      <section className="group"><h3>Why it’s good</h3><p>{why}</p></section>
    </Modal>
  );
}
