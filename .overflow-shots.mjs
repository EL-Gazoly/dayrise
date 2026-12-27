import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3000";
const OUT = "/tmp/dayrise-shots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: "chrome" });

async function boot(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const start = page.getByRole("button", { name: "Start my day" });
  if (await start.count()) await start.click();
  await page.waitForTimeout(400);
  return { context, page };
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

for (const [w, h, tag] of [[390, 844, "m"], [768, 1024, "t"], [1280, 800, "d"]]) {
  const { context, page } = await boot(w, h);
  for (const route of ["today", "habits", "goals", "life-list", "review", "insights"]) {
    await page.goto(BASE + "/#" + route);
    await page.waitForTimeout(350);
    await shot(page, `${tag}-${route}`);
  }
  await page.goto(BASE + "/#today");
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Time blocks" }).click();
  await page.waitForTimeout(200);
  await shot(page, `${tag}-time`);
  await page.getByRole("button", { name: "Matrix" }).click();
  await page.waitForTimeout(200);
  await shot(page, `${tag}-matrix`);
  await page.getByRole("button", { name: "Board" }).click();

  const newTask = page.getByRole("button", { name: "New task" });
  if (await newTask.count()) await newTask.first().click();
  else await page.locator("#fab").click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${tag}-dialog-task.png` });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${tag}-dialog-settings.png` });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Pick a date" }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${tag}-dialog-cal.png` });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Plan the day" }).first().click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${tag}-dialog-plan.png` });
  await page.keyboard.press("Escape");

  await context.close();
}

await browser.close();
console.log("done");
