import { expect, test, type Page } from "@playwright/test";
import { box, card, quickAdd, start, titles } from "./helpers";

/** Real touch input, through the browser's own scrolling and gesture handling. */
async function finger(page: Page) {
  const c = await page.context().newCDPSession(page), send = (type: string, p?: number[]) => c.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  let at = [0, 0];
  return {
    down: async (x: number, y: number) => { at = [x, y]; await send("touchStart", at); }, up: () => send("touchEnd"),
    to: async (x: number, y: number) => { for (let i = 1; i <= 10; i++) { await send("touchMove", [at[0] + ((x - at[0]) * i) / 10, at[1] + ((y - at[1]) * i) / 10]); await page.waitForTimeout(12); } at = [x, y]; },
  };
}
test.beforeEach(({ page }) => { page.on("pageerror", (e) => { throw e; }); });

test("long press drags to the dock, a swipe scrolls instead", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Start empty" }).click(); await quickAdd(page, "Alpha", "Bravo", "Charlie");
  await page.locator("h1").click();
  const f = await finger(page); let b = await box(card(page, "Bravo"));
  await f.down(b.x + 100, b.y + 24); await page.waitForTimeout(350);
  await expect(page.locator(".ghost")).toHaveCount(1); await expect(page.locator("#dock")).toBeVisible();
  const d = (await page.locator('#dock [data-drop="doing"]').boundingBox())!;
  await f.to(d.x + d.width / 2, d.y + d.height / 2); await f.up();
  await expect.poll(() => titles(page, "doing")).toEqual(["Bravo"]);
  b = await box(card(page, "Alpha")); const y = await page.evaluate(() => scrollY);
  await f.down(b.x + 100, b.y + 24); await f.to(b.x + 100, b.y - 150); await f.up(); await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(y);
  expect(await titles(page, "todo")).toEqual(["Alpha", "Charlie"]);
});

test("the grip drags at once and reorders", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Start empty" }).click(); await quickAdd(page, "Alpha", "Bravo", "Charlie");
  await page.locator("h1").click(); 
  const f = await finger(page), g = await box(card(page, "Charlie").locator(".grip")), a = (await card(page, "Alpha").boundingBox())!;
  await f.down(g.x + g.width / 2, g.y + g.height / 2); await f.to(a.x + a.width / 2, a.y + 6); await f.up();
  await expect.poll(() => titles(page, "todo")).toEqual(["Charlie", "Alpha", "Bravo"]);
});

test("no view scrolls sideways", async ({ page }) => {
  await start(page, { samples: true });
  for (const width of [320, 360, 412, 768]) for (const r of ["today", "habits", "goals", "life-list", "review", "insights"]) {
    await page.setViewportSize({ width, height: 780 }); await page.goto("/#" + r);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${r} at ${width}`).toBeLessThanOrEqual(width);
  }
});

test("with the keyboard up, a sheet fits what is left of the screen", async ({ page }) => {
  // A stand-in for iOS, which shrinks only the visual viewport and may pan it.
  await page.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { value: vv });
    // With its toolbar collapsed, iOS reports a root shorter than the box that fixed elements hang from.
    Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get() { return this === document.documentElement ? innerHeight - 82 : (Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight")?.get?.call(this) ?? this.getBoundingClientRect().height); } });
  });
  await page.goto("/"); await page.getByRole("button", { name: "Start empty" }).click(); await expect(page.locator("dialog")).toHaveCount(0);
  await page.locator("#fab").click(); await expect(page.locator("#title")).toBeFocused();
  // A page panned under a sheet is put back; left there, iOS reports a sliver as the view and the sheet shrinks.
  await page.evaluate(() => { window.scrollTo = ((_x: number, y: number) => { document.documentElement.dataset.back = String(y); }) as typeof window.scrollTo; });
  for (const panned of [false, true]) {
    const see = await page.evaluate((panned) => {
      const vv = window.visualViewport as unknown as { height: number; offsetTop: number }, full = innerHeight;
      vv.height = full - 340; vv.offsetTop = panned ? 340 : 0; (vv as unknown as EventTarget).dispatchEvent(new Event("resize"));
      return { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };
    }, panned);
    if (panned) await expect(page.locator("html")).toHaveAttribute("data-back", "0");
    for (const part of [".dh", "#title", ".df"]) await expect.poll(async () => { const b = (await page.locator("dialog " + part).boundingBox())!; return b.y >= see.top && b.y + b.height <= see.bottom + 1; }, { message: `${part}, panned ${panned}` }).toBe(true);
  }
});

test("a phone has four tabs below, and Search and Settings above", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Start empty" }).click(); await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator("#nav").getByRole("link")).toHaveCount(4); await expect(page.locator("#nav").getByRole("button")).toHaveCount(0);
  await page.locator("#tools").getByRole("button", { name: "Settings" }).click(); await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("Reload app restarts the page and keeps the tasks", async ({ page }) => {
  await start(page); await quickAdd(page, "Keep me");
  await page.getByRole("button", { name: "Settings" }).first().click();
  await page.evaluate(() => { (window as { old?: boolean }).old = true; });
  await page.getByRole("button", { name: "Reload app" }).click();
  await expect.poll(() => page.evaluate(() => (window as { old?: boolean }).old ?? false).catch(() => true)).toBe(false);
  await expect(card(page, "Keep me")).toBeVisible();
});

test("date and time boxes keep to their width on iPhone, and a task can repeat every few days", async ({ page }) => {
  await start(page); await quickAdd(page, "Water plants");
  await card(page, "Water plants").locator(".t").click();
  // iOS only lets a date box shrink once its own styling is switched off.
  const looks = await page.locator("dialog input[type^=date], dialog input[type=time]").evaluateAll((all) => all.map((e) => getComputedStyle(e).appearance));
  expect(looks).toEqual(["none", "none", "none"]);
  await page.getByLabel("Repeat").selectOption({ label: "Every few days" });
  await page.getByLabel("Days between, counting the first").fill("3");
  await page.getByRole("button", { name: "Save" }).click();
  await card(page, "Water plants").locator(".t").click();
  await expect(page.getByLabel("Repeat")).toHaveValue("every");
  await expect(page.getByLabel("Days between, counting the first")).toHaveValue("3");
});

test("a task three times a day is ticked one time at a time", async ({ page }) => {
  await start(page); await quickAdd(page, "Medicine");
  await card(page, "Medicine").locator(".t").click();
  await page.getByRole("button", { name: "Add a time" }).click(); await page.getByLabel("Time 1", { exact: true }).fill("08:00");
  await page.getByRole("button", { name: "Add a time" }).click(); await page.getByLabel("Time 2", { exact: true }).fill("14:00");
  await page.getByRole("button", { name: "Add a time" }).click(); await page.getByLabel("Time 3", { exact: true }).fill("20:00");
  await expect(page.getByLabel("Time block, starts at")).toHaveCount(0);
  await page.getByRole("button", { name: "Save" }).click();
  const doses = card(page, "Medicine").locator(".dose");
  await expect(doses).toHaveCount(3);
  await doses.nth(0).click(); await doses.nth(1).click();
  await expect(doses.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "Medicine")).not.toHaveClass(/done/);
  await expect(page.locator(`[data-drop="doing"] [data-card]`)).toHaveCount(1);
  await doses.nth(2).click();
  await expect(card(page, "Medicine")).toHaveClass(/done/);
});

test("steps are ticked on the task itself, and a long address becomes a short link", async ({ page }) => {
  await start(page); await quickAdd(page, "Read https://www.example.com/a/very/long/path");
  const c = card(page, "Read");
  await expect(c.locator(".t")).toContainText("Read example.com/…");
  await expect(c.getByRole("link", { name: "example.com/…" })).toHaveAttribute("href", "https://www.example.com/a/very/long/path");
  await c.locator(".t").click();
  await page.getByText("Steps, goal and notes").click();
  await page.getByLabel("Add a step").fill("Chapter one"); await page.getByLabel("Add a step").press("Enter");
  await page.getByLabel("Notes").fill("see https://docs.example.org/x");
  await expect(page.locator("dialog").getByRole("link", { name: "docs.example.org/…" })).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await c.getByRole("checkbox", { name: "Chapter one" }).check();
  await expect(c).toContainText("1 of 1 steps");
  await expect(c.getByRole("link")).toHaveCount(2);
});

test("a repeating task is reminded at a time, can end, and is ticked in Time blocks", async ({ page }) => {
  await start(page); await quickAdd(page, "Pill @8 @20 every day");
  await card(page, "Pill").locator(".t").click();
  await expect(page.getByLabel("Remind me")).toHaveAttribute("type", "time");
  await page.getByLabel("Remind me").fill("07:30"); await page.getByLabel("Ends on").fill("2020-01-01");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("dialog")).toBeVisible(); // it cannot end before it starts
  await page.getByLabel("Ends on").fill("2099-01-01"); await page.getByRole("button", { name: "Save" }).click();
  await card(page, "Pill").locator(".t").click();
  await expect(page.getByLabel("Remind me")).toHaveValue("07:30"); await expect(page.getByLabel("Ends on")).toHaveValue("2099-01-01");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Time blocks" }).click();
  await expect(page.locator(".blk")).toHaveCount(2);
  await page.locator(".blk .bt").first().click();
  await expect(page.locator(".blk .bt").first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".blk .bt").nth(1)).toHaveAttribute("aria-pressed", "false");
});
