import { chromium } from "@playwright/test";

const BASE = "http://localhost:3000";
const WIDTHS = [320, 340, 360, 375, 390, 412, 480, 600, 640, 699, 700, 768, 820, 899, 900, 960, 1024, 1100, 1199, 1200, 1280, 1440];

function overflowInfo() {
  const vw = document.documentElement.clientWidth;
  const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  const html = document.documentElement;
  const body = document.body;
  const offenders = [];
  const seen = new Set();
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest(".scroll, .skip, dialog, #tip")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.right > vw + 1 || r.left < -1) {
      let node = el;
      while (node && node !== document.body) {
        const cs = getComputedStyle(node);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 1) break;
        node = node.parentElement;
      }
      if (node && node !== document.body) continue;
      const key = (el.id || el.className?.baseVal || el.className || el.tagName) + Math.round(r.left);
      if (seen.has(key)) continue;
      seen.add(key);
      offenders.push({
        tag: el.tagName,
        id: el.id,
        cls: String(el.className?.baseVal || el.className || "").slice(0, 70),
        left: +r.left.toFixed(1),
        right: +r.right.toFixed(1),
        w: +r.width.toFixed(1),
      });
    }
  }
  return {
    vw, sw, overflow: +(sw - vw).toFixed(1),
    htmlScroll: html.scrollWidth, bodyScroll: body.scrollWidth,
    count: offenders.length, offenders: offenders.slice(0, 10),
  };
}

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const start = page.getByRole("button", { name: "Start my day" });
if (await start.count()) await start.click();
await page.waitForTimeout(400);

// ensure content
await page.goto(BASE + "/#habits");
await page.waitForTimeout(300);
if (await page.getByRole("button", { name: "Design your first habit" }).count()) {
  await page.getByRole("button", { name: "Design your first habit" }).click();
  await page.getByLabel("Habit", { exact: true }).fill("Read something very long habit name that should wrap");
  await page.getByRole("button", { name: "Add habit" }).click();
  await page.waitForTimeout(300);
}
const hist = page.getByRole("button", { name: "History" }).first();
if (await hist.count()) { await hist.click(); await page.waitForTimeout(200); }

await page.goto(BASE + "/#goals");
await page.waitForTimeout(200);
if (await page.getByRole("button", { name: "Set your first goal" }).count()) {
  await page.getByRole("button", { name: "Set your first goal" }).click();
  await page.getByLabel("Goal", { exact: true }).fill("Run a very long goal title that must not overflow the card");
  await page.getByRole("button", { name: "Set goal" }).click();
  await page.waitForTimeout(300);
}

await page.goto(BASE + "/#life-list");
await page.waitForTimeout(200);
if (await page.getByLabel("I want to").count()) {
  await page.getByLabel("I want to").fill("See the northern lights and a very long wish title");
  await page.getByRole("button", { name: "Add to list" }).click();
  await page.waitForTimeout(200);
}

const findings = [];
async function check(label, width) {
  const info = await page.evaluate(overflowInfo);
  if (info.overflow > 0 || info.count > 0) findings.push({ width, route: label, ...info });
}

for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  for (const route of ["today", "habits", "goals", "life-list", "review", "insights"]) {
    await page.goto(BASE + "/#" + route);
    await page.waitForTimeout(180);
    await check(route, width);
  }
  await page.goto(BASE + "/#today");
  await page.waitForTimeout(150);
  for (const name of ["Time blocks", "Matrix"]) {
    await page.getByRole("button", { name }).click();
    await page.waitForTimeout(120);
    await check("today-" + name, width);
  }
}

// dialogs at tight widths
for (const width of [320, 390, 700, 900, 1280]) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(BASE + "/#today");
  await page.waitForTimeout(200);
  const fab = page.locator("#fab");
  const newBtn = page.getByRole("button", { name: "New task" });
  if (await newBtn.count() && await newBtn.first().isVisible()) await newBtn.first().click();
  else await fab.click();
  await page.waitForTimeout(200);
  await check("dialog-task", width);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(200);
  await check("dialog-settings", width);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search" }).click().catch(async () => {
    await page.keyboard.press("/");
  });
  await page.waitForTimeout(200);
  await check("dialog-search", width);
  await page.keyboard.press("Escape");
}

console.log(JSON.stringify({ n: findings.length, findings }, null, 2));
await browser.close();
