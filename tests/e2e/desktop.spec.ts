import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { card, drag, quickAdd, start, titles, zone } from "./helpers";

test.beforeEach(({ page }) => { page.on("pageerror", (e) => { throw e; }); });

test("drag moves between columns, reorders, and fills the Top 3", async ({ page }) => {
  await start(page); await quickAdd(page, "Alpha", "Bravo", "Charlie", "Delta", "Echo");
  await drag(page, card(page, "Charlie"), card(page, "Alpha"), [0.5, 0.1]);
  await expect.poll(() => titles(page, "todo")).toEqual(["Charlie", "Alpha", "Bravo", "Delta", "Echo"]);
  await drag(page, card(page, "Alpha"), zone(page, "doing"));
  await expect.poll(() => titles(page, "doing")).toEqual(["Alpha"]);
  await drag(page, card(page, "Bravo"), zone(page, "done"));
  await expect.poll(() => titles(page, "done")).toEqual(["Bravo"]);
  for (const t of ["Charlie", "Delta", "Echo"]) await drag(page, card(page, t), zone(page, "top"), [0.9, 0.6]);
  await expect.poll(() => titles(page, "top")).toEqual(["Charlie", "Delta", "Echo"]);
  await drag(page, card(page, "Alpha"), zone(page, "top"), [0.9, 0.6]);
  await expect(page.locator("#toasts")).toContainText("Top 3 is full");
  expect(await titles(page, "doing")).toEqual(["Alpha"]);
  await page.reload();
  await expect.poll(() => titles(page, "top")).toEqual(["Charlie", "Delta", "Echo"]);
  await expect(page.locator(".ghost,.ins,.lift")).toHaveCount(0);
});

test("a drag is one undo step, Escape cancels, and a click still opens the task", async ({ page }) => {
  await start(page); await quickAdd(page, "Alpha", "Bravo");
  await drag(page, card(page, "Alpha"), zone(page, "done"));
  await expect.poll(() => titles(page, "done")).toEqual(["Alpha"]);
  await page.locator("h1").click(); await page.keyboard.press("Control+z");
  await expect.poll(() => titles(page, "todo")).toEqual(["Alpha", "Bravo"]);
  const b = (await card(page, "Bravo").boundingBox())!;
  await page.mouse.move(b.x + 90, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 500, b.y + 30, { steps: 5 });
  await page.keyboard.press("Escape"); await page.mouse.up();
  expect(await titles(page, "todo")).toEqual(["Alpha", "Bravo"]);
  await card(page, "Bravo").locator(".t").click();
  await expect(page.locator("#title")).toHaveValue("Bravo");
});

test("keyboard moves do what dragging does", async ({ page }) => {
  await start(page); await quickAdd(page, "Alpha", "Bravo");
  await card(page, "Alpha").locator(".t").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => titles(page, "todo")).toEqual(["Bravo", "Alpha"]);
  await card(page, "Alpha").locator(".t").focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => titles(page, "doing")).toEqual(["Alpha"]);
});

test("matrix and time blocks accept drops", async ({ page }) => {
  await start(page); await quickAdd(page, "Alpha 60m");
  await page.getByRole("button", { name: "Matrix" }).click();
  await expect.poll(() => titles(page, "unsorted")).toEqual(["Alpha"]);
  await drag(page, card(page, "Alpha"), zone(page, "q11"));
  await expect.poll(() => titles(page, "q11")).toEqual(["Alpha"]);
  await page.getByRole("button", { name: "Time blocks" }).click();
  const tl = (await zone(page, "time").boundingBox())!, c = (await card(page, "Alpha").boundingBox())!;
  await page.mouse.move(c.x + 100, c.y + 14); await page.mouse.down(); await page.mouse.move(tl.x + 200, tl.y + 60, { steps: 6 });
  await page.mouse.move(tl.x + 200, tl.y + 3 * 56 + 12, { steps: 4 }); await page.mouse.up();
  await expect(page.locator(".blk")).toContainText("10:00");
});

test("repeating tasks appear each day, complete per day, and never duplicate", async ({ page }) => {
  await start(page, { samples: true });
  expect((await titles(page, "todo")).sort()).toEqual(["Clear the inbox", "Move for 20 minutes", "Plan the day"]);
  await card(page, "Clear the inbox").getByRole("checkbox").click();
  await page.keyboard.press("]");
  await expect(page.locator("h1")).toContainText("Tomorrow");
  expect((await titles(page, "todo")).sort()).toEqual(["Clear the inbox", "Move for 20 minutes", "Plan the day"]);
  await page.keyboard.press("]"); await page.keyboard.press("]"); // Saturday
  expect((await titles(page, "todo")).sort()).toEqual(["Move for 20 minutes", "Plan the day", "Tidy one room"]);
  await page.keyboard.press("t"); await page.reload();
  await expect.poll(() => titles(page, "done")).toEqual(["Clear the inbox"]);
  await expect(page.locator("#view [data-card]")).toHaveCount(3);
  await page.keyboard.press("[");
  await expect(page.locator("#view [data-card]")).toHaveCount(0);
});

test("editing a repeat for one day or for good, and deleting it", async ({ page }) => {
  await start(page); await quickAdd(page, "Stretch every day");
  await card(page, "Stretch").locator(".t").click();
  await page.getByRole("radio", { name: "Just this day" }).check(); await page.locator("#title").fill("Stretch longer"); await page.getByRole("button", { name: "Save" }).click();
  await expect(card(page, "Stretch longer")).toHaveCount(1);
  await page.keyboard.press("]"); await expect(card(page, "Stretch longer")).toHaveCount(0); await expect(card(page, "Stretch")).toHaveCount(1);
  await card(page, "Stretch").locator(".t").click(); await page.locator("#title").fill("Yoga"); await page.getByLabel("Repeat").selectOption("weekdays"); await page.getByRole("button", { name: "Save" }).click();
  await expect(card(page, "Yoga")).toHaveCount(1);
  await page.keyboard.press("]"); await expect(card(page, "Yoga")).toHaveCount(1);
  await page.keyboard.press("]"); await expect(page.locator("#view [data-card]")).toHaveCount(0); // Saturday
  await page.keyboard.press("["); await card(page, "Yoga").locator(".t").click();
  await page.getByRole("button", { name: "Delete" }).click(); await page.getByRole("button", { name: "This and later days" }).click();
  await expect(card(page, "Yoga")).toHaveCount(0);
  await page.keyboard.press("["); await expect(card(page, "Yoga")).toHaveCount(1);
});

test("next day: board is fresh, unfinished work rolls over in one tap", async ({ page }) => {
  await start(page, { samples: true }); await quickAdd(page, "Write report");
  await page.clock.setSystemTime(new Date("2026-03-12T14:00:00")); await page.reload();
  await expect(card(page, "Plan the day")).toHaveCount(1); await expect(card(page, "Write report")).toHaveCount(0);
  await expect(page.locator(".prompt")).toContainText("1 unfinished task from yesterday: Write report");
  await page.getByRole("button", { name: "Move to today" }).click();
  await expect(card(page, "Write report")).toHaveCount(1); await expect(page.locator(".prompt")).toHaveCount(0);
  await expect(page.locator("#view [data-card]")).toHaveCount(4);
});

test("midnight passes while the app is open", async ({ page }) => {
  await start(page, { at: "2026-03-11T23:59:30" });
  await expect(page.locator("h1")).toContainText("11");
  await page.clock.runFor(90000);
  await expect(page.locator("h1")).toHaveText(/Today.*12/);
});

test("calendar jump and month edges", async ({ page }) => {
  await start(page); await page.getByRole("button", { name: "Pick a date" }).click();
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: /Saturday.*February 28|28 February/ }).click();
  await expect(page.locator("h1")).toContainText("February 28");
  await page.keyboard.press("]"); await expect(page.locator("h1")).toContainText("March 1");
  await page.getByRole("button", { name: "Back to today" }).click(); await expect(page.locator("h1")).toContainText("Today");
});

test("habits: check off on the board, small version, streak and freeze", async ({ page }) => {
  await start(page); await page.keyboard.press("2");
  await page.getByRole("button", { name: "New habit" }).click();
  await page.getByLabel("Habit", { exact: true }).fill("Read"); await page.getByLabel(/Two-minute version/).fill("One page"); await page.getByRole("button", { name: "Add habit" }).click();
  await page.getByRole("checkbox", { name: /Read, .*March 10/ }).click();
  await page.keyboard.press("1"); await page.getByRole("button", { name: "2-min version" }).click();
  await expect(page.locator(".hab")).toContainText("Small version. It counts.");
  await page.keyboard.press("2"); await expect(page.locator(".stat b").first()).toHaveText("2");
  await page.reload(); await expect(page.locator(".stat b").first()).toHaveText("2");
  await page.getByRole("button", { name: /Freeze today/ }).click();
  await expect(page.getByRole("button", { name: "Unfreeze today" })).toBeVisible();
});

test("goal progress follows milestones and linked tasks", async ({ page }) => {
  await start(page); await page.keyboard.press("3");
  await page.getByRole("button", { name: "Set your first goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill("Run 10K"); await page.getByLabel(/First small step/).fill("Buy shoes"); await page.getByRole("button", { name: "Set goal" }).click();
  await page.getByLabel("Add a milestone").first().fill("Run 5K"); await page.keyboard.press("Enter");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("checkbox", { name: "Run 5K" }).click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  await page.keyboard.press("1"); await card(page, "Buy shoes").getByRole("checkbox").click(); await page.keyboard.press("3");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});

test("life list, weekly review, reflection and search", async ({ page }) => {
  await start(page); await page.goto("/#life-list");
  await page.getByLabel("I want to").fill("See the northern lights"); await page.keyboard.press("Enter");
  await page.getByRole("checkbox", { name: "See the northern lights" }).click(); await expect(page.locator(".wish.done")).toHaveCount(1);
  await page.getByRole("link", { name: "Weekly review" }).click(); await page.getByLabel(/next week’s focus/).fill("Rest more"); await page.getByRole("button", { name: "Finish review" }).click();
  for (let i = 0; i < 5; i++) await page.keyboard.press("]");
  await expect(page.locator("#sky")).toContainText("Rest more");
  await page.keyboard.press("t"); await page.getByRole("button", { name: "Reflect" }).click();
  await page.getByRole("radio", { name: "Good" }).check(); await page.getByLabel("What went well?").fill("Calm <b>day</b>"); await page.getByLabel(/Tomorrow’s first thing/).fill("Call Sam"); await page.getByRole("button", { name: "Save reflection" }).click();
  await page.keyboard.press("4"); await expect(page.locator(".entry")).toContainText("Calm <b>day</b>");
  await page.keyboard.press("/"); await page.getByLabel("Search everything").fill("sam"); await page.keyboard.press("Enter");
  await expect(page.locator("#title")).toHaveValue("Call Sam");
});

test("focus timer survives a reload and logs time", async ({ page }) => {
  await start(page); await quickAdd(page, "Deep work");
  await page.getByRole("button", { name: "Focus on Deep work" }).click(); await expect(page.locator(".clock")).toBeVisible();
  await page.clock.runFor(60000); await page.getByRole("button", { name: "Hide" }).click(); await page.reload();
  await expect(page.locator("#pill")).toContainText(/23:|24:/);
  await page.clock.runFor(25 * 60000);
  await expect(page.locator("#pill")).toContainText("Break");
  await page.keyboard.press("4"); await expect(page.locator(".today-ring")).toContainText("25m");
});

test("export, erase, import", async ({ page }) => {
  await start(page); await quickAdd(page, "Keep me", "Stretch every day");
  await page.getByRole("button", { name: "Settings" }).click();
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const path = (await d.path())!; expect(JSON.parse(readFileSync(path, "utf8")).app).toBe("dayrise");
  await page.getByRole("button", { name: "Erase all data" }).click(); await page.getByRole("button", { name: "Erase everything" }).click();
  await page.getByRole("button", { name: "Start empty" }).click(); await expect(page.locator("#view [data-card]")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click(); await page.locator("input[type=file]").setInputFiles(path); await page.getByRole("button", { name: "Replace everything" }).click();
  await page.getByRole("button", { name: "Close" }).first().click(); await expect(page.locator("#view [data-card]")).toHaveCount(2);
});

test("works with storage blocked", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); Object.defineProperty(window, "indexedDB", { get() { throw new Error("blocked"); } }); });
  await start(page); await quickAdd(page, "Still works"); await expect(card(page, "Still works")).toHaveCount(1);
});

test("installable, and opens offline after one visit", async ({ page, context, request }) => {
  const man = await (await request.get("/manifest.webmanifest")).json();
  expect(man).toMatchObject({ display: "standalone", start_url: "/" });
  for (const i of man.icons) expect((await request.get(i.src)).ok()).toBe(true);
  await page.goto("/"); await page.getByRole("button", { name: "Start empty" }).click(); await quickAdd(page, "Offline task");
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(400);
  await context.setOffline(true); await page.reload();
  await expect(card(page, "Offline task")).toHaveCount(1);
  await quickAdd(page, "Added offline"); await page.reload(); await expect(card(page, "Added offline")).toHaveCount(1);
  const fonts = await page.evaluate(async () => {
    const css = getComputedStyle(document.documentElement);
    const name = (v: string) => css.getPropertyValue(v).split(",")[0].trim();
    // Still offline: loading must succeed from the saved copy.
    await Promise.all([document.fonts.load("700 20px " + name("--font-sans")), document.fonts.load("700 20px " + name("--font-display"))]);
    return { sans: document.fonts.check("700 20px " + name("--font-sans")), display: document.fonts.check("700 20px " + name("--font-display")) };
  });
  expect(fonts.sans).toBe(true);
  expect(fonts.display).toBe(true);
});

test("the water follows the tasks, and its white copy of the words stays out of the way", async ({ page }) => {
  await start(page); await quickAdd(page, "Alpha", "Bravo");
  const sky = page.locator("#sky"), level = () => sky.evaluate((e) => Math.round(+getComputedStyle(e).getPropertyValue("--level")));
  await expect.poll(level).toBe(0);
  await card(page, "Alpha").getByRole("checkbox").click(); await expect.poll(level).toBe(50);
  await expect(sky.locator(".count").first()).toContainText("1 of 2 done");
  await card(page, "Bravo").getByRole("checkbox").click(); await expect.poll(level).toBe(100);
  // Buttons work under water, and the copy is hidden from the keyboard and screen readers.
  await expect(page.getByRole("button", { name: "Previous day" })).toHaveCount(1);
  await expect(sky.locator(".sea")).toHaveAttribute("aria-hidden", "true"); await expect(sky.locator(".sea")).toHaveAttribute("inert", "");
  await page.getByRole("button", { name: "Next day" }).click(); await expect(page.locator("h1")).toContainText("Tomorrow"); await expect.poll(level).toBe(0);
});

test("a closing dialog frees the keyboard at once and leaves nothing over the page", async ({ page }) => {
  await start(page); await page.keyboard.press("n"); await page.locator("#title").fill("Never saved");
  await page.keyboard.press("Escape"); await page.keyboard.press("2"); await expect(page.locator("h1")).toHaveText("Habits");
  await expect(page.locator("dialog,.scrim")).toHaveCount(0);
});

test("an info mark explains a method, also on top of another dialog", async ({ page }) => {
  await start(page); await page.getByRole("button", { name: "Matrix" }).click();
  await page.getByRole("button", { name: "Explain this view" }).click(); await expect(page.getByRole("dialog", { name: "Eisenhower matrix" })).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.locator("dialog")).toHaveCount(0);
  await page.keyboard.press("f"); await page.getByRole("button", { name: "How focus rounds help" }).click();
  await expect(page.getByRole("dialog", { name: "Pomodoro focus rounds" })).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.getByRole("dialog", { name: "Pomodoro focus rounds" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Focus" })).toBeVisible();
});

test("a reminder can be set on a task and is kept", async ({ page }) => {
  await start(page);
  await quickAdd(page, "Call the bank");
  await card(page, "Call the bank").click();
  await page.getByLabel("Remind me").fill("2026-03-12T18:00");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await card(page, "Call the bank").click();
  await expect(page.getByLabel("Remind me")).toHaveValue("2026-03-12T18:00");
});

test("profiles: pick one when adding, and Insights says what you did", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Settings" }).first().click(); await page.getByRole("button", { name: "Edit profiles" }).click();
  await page.getByLabel("New profile").fill("Work"); await page.getByRole("button", { name: "Add", exact: true }).click(); await page.getByRole("button", { name: "Close" }).last().click();
  await page.getByLabel("Profile for the new task").selectOption({ label: "Work" });
  await quickAdd(page, "Send report", "Fix bug");
  await card(page, "Send report").click();
  await expect(page.getByRole("dialog").getByRole("combobox", { name: /^Profile/ })).toHaveValue(/.+/);
  await page.getByRole("radio", { name: "Done" }).check(); await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog,.scrim")).toHaveCount(0);
  // Last, because a jump of the test clock leaves closing animations unfinished.
  await page.getByRole("button", { name: "Focus on Fix bug" }).click(); await page.clock.runFor(10 * 60000); await page.getByRole("button", { name: "End session" }).click();
  await page.keyboard.press("4");
  const did = page.getByRole("region", { name: "What you did" });
  await expect(did.getByRole("button", { name: /Work/ })).toContainText("1 task");
  await expect(did.getByRole("button", { name: /Work/ })).toContainText("10m");
  await did.getByRole("button", { name: /Work/ }).click();
  await expect(did).toContainText("Send report");
  await expect(did).toContainText("Fix bug · worked on");
});

test("deleting the profile the board is filtered to brings everything back", async ({ page }) => {
  await start(page, {});
  const add = async (name: string) => {
    await page.getByRole("button", { name: "Settings" }).first().click(); await page.getByRole("button", { name: "Edit profiles" }).click();
    await page.getByLabel("New profile").fill(name); await page.getByRole("button", { name: "Add", exact: true }).click(); await page.getByRole("button", { name: "Close" }).last().click();
  };
  await add("Work"); await add("Study");
  await quickAdd(page, "one #work", "two #study", "three");
  await page.getByLabel("Filter by profile").selectOption({ label: "Work" });
  await expect(card(page, "three")).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).first().click(); await page.getByRole("button", { name: "Edit profiles" }).click();
  await page.getByRole("button", { name: "Delete Work" }).click(); await page.getByRole("button", { name: "Close" }).last().click();
  await expect(card(page, "three")).toBeVisible(); await expect(card(page, "two")).toBeVisible();
});

test("a repeat can be stopped after today’s reminder has passed", async ({ page }) => {
  await start(page); await quickAdd(page, "Walk every day");
  await card(page, "Walk").locator(".t").click();
  await page.getByLabel("Remind me").fill("00:00"); await page.getByRole("button", { name: "Save" }).click();
  await card(page, "Walk").locator(".t").click();
  await page.getByLabel("Repeat").selectOption("none");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await card(page, "Walk").locator(".t").click();
  await expect(page.getByLabel("Repeat")).toHaveValue("none");
  await expect(page.getByLabel("Remind me")).toHaveValue("");
});
