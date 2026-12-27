import { chromium } from "@playwright/test";

const BASE = "http://localhost:3000";
const WIDTHS = [320, 360, 375, 390, 412, 430, 600, 699, 700, 768, 899, 900, 1024, 1100, 1199, 1200, 1280, 1440, 1600];
const ROUTES = ["today", "habits", "goals", "life-list", "review", "insights"];

function overflowInfo() {
  const vw = document.documentElement.clientWidth;
  const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  const htmlOx = getComputedStyle(document.documentElement).overflowX;
  const bodyOx = getComputedStyle(document.body).overflowX;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    if (el.classList?.contains("skip") || el.id === "tip") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 && r.height < 1) continue;
    if (r.right > vw + 1.5 || r.left < -1.5) {
      offenders.push({
        tag: el.tagName,
        id: el.id,
        cls: String(el.className || "").slice(0, 80),
        left: +r.left.toFixed(1),
        right: +r.right.toFixed(1),
        w: +r.width.toFixed(1),
      });
    }
  }
  return { vw, sw, overflow: +(sw - vw).toFixed(1), htmlOx, bodyOx, count: offenders.length, offenders: offenders.slice(0, 15) };
}

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", e.message));

await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(800);

const startEmpty = page.getByRole("button", { name: "Start empty" });
if (await startEmpty.count()) {
  await startEmpty.click();
  await page.waitForTimeout(400);
}

const unlock = page.getByRole("button", { name: "Unlock" });
if (await unlock.count()) {
  console.log("LOCKED");
}

// Seed a bit of content if empty
const quick = page.locator("#quick");
if (await quick.count()) {
  const cards = await page.locator("[data-card]").count();
  if (cards < 3) {
    for (const t of ["Write a very long task title that should wrap instead of overflowing the card on small screens", "Buy milk 15m", "Call Sam @14:30"]) {
      await quick.fill(t);
      await quick.press("Enter");
    }
  }
}

const findings = [];

for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 800 });
  for (const route of ROUTES) {
    await page.goto(BASE + "/#" + route, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(250);
    const info = await page.evaluate(overflowInfo);
    if (info.overflow > 0 || info.count > 0) findings.push({ width, route, ...info });
  }
  // today boards
  await page.goto(BASE + "/#today", { waitUntil: "domcontentloaded" });
}

async function check(label, width) {
  const info = await page.evaluate(overflowInfo);
  if (info.overflow > 0 || info.count > 0) findings.push({ width, route: label, ...info });
}

for (const width of [320, 390, 768, 1024, 1280]) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(BASE + "/#today");
  await page.waitForTimeout(300);
  for (const name of ["Time blocks", "Matrix"]) {
    const btn = page.getByRole("button", { name });
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(200);
      await check("today-" + name, width);
    }
  }
  // dialogs
  await page.getByRole("button", { name: "Board" }).click().catch(() => {});
  await page.getByRole("button", { name: "New task" }).first().click().catch(async () => {
    await page.locator("#fab").click();
  });
  await page.waitForTimeout(250);
  await check("dialog-task", width);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(250);
  await check("dialog-settings", width);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  await page.getByRole("button", { name: "Pick a date" }).click();
  await page.waitForTimeout(250);
  await check("dialog-calendar", width);
  await page.keyboard.press("Escape");
}

// habits with history/heatmap if possible
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(BASE + "/#habits");
await page.waitForTimeout(300);
const newHabit = page.getByRole("button", { name: "New habit" });
if (await newHabit.count()) {
  // if empty, create one
}
const design = page.getByRole("button", { name: "Design your first habit" });
if (await design.count()) {
  await design.click();
  await page.getByLabel("Habit", { exact: true }).fill("Read");
  await page.getByRole("button", { name: "Add habit" }).click();
  await page.waitForTimeout(300);
}
await check("habits-with-habit-390", 390);
const history = page.getByRole("button", { name: "History" }).first();
if (await history.count()) {
  await history.click();
  await page.waitForTimeout(300);
  await check("habits-history-390", 390);
}
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(200);
await check("habits-history-1280", 1280);

console.log(JSON.stringify({ findingsCount: findings.length, findings }, null, 2));
await browser.close();
