import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const OUT = "/tmp/dayrise-after";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto("http://192.168.1.3:3000", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
if (await page.getByRole("button", { name: "Start my day" }).count()) await page.getByRole("button", { name: "Start my day" }).click();
await page.waitForTimeout(300);

await page.goto("http://localhost:3000/#habits");
await page.waitForTimeout(200);
if (await page.getByRole("button", { name: "Design your first habit" }).count()) {
  await page.getByRole("button", { name: "Design your first habit" }).click();
  await page.getByLabel("Habit", { exact: true }).fill("Read");
  await page.getByRole("button", { name: "Add habit" }).click();
  await page.waitForTimeout(300);
}

const findings = [];
async function check(label, width) {
  const info = await page.evaluate(() => {
    const html = document.documentElement;
    window.scrollTo(9999, 0);
    const x = scrollX;
    window.scrollTo(0, 0);
    const heat = document.querySelector(".heat")?.getBoundingClientRect();
    const nav = document.getElementById("nav")?.getBoundingClientRect();
    const labels = [...document.querySelectorAll("#nav a, #nav button")].filter((el) => getComputedStyle(el).display !== "none").map((el) => {
      const r = el.getBoundingClientRect();
      return { t: el.textContent, left: r.left, right: r.right, w: r.width };
    });
    return {
      x, sw: html.scrollWidth, cw: html.clientWidth,
      heat: heat && { left: heat.left, right: heat.right, w: heat.width, h: heat.height },
      nav: nav && { left: nav.left, right: nav.right, w: nav.width },
      labels,
    };
  });
  if (info.x > 0 || info.sw > info.cw + 0.5) findings.push({ label, width, ...info });
  if (info.heat && (info.heat.right > info.cw + 1 || info.heat.left < -1)) findings.push({ label: label + "-heat", width, heat: info.heat, cw: info.cw });
  return info;
}

const shots = [];
for (const width of [320, 390, 685, 768, 900, 1280]) {
  await page.setViewportSize({ width, height: width < 700 ? 740 : 900 });
  for (const route of ["today", "habits", "goals", "insights"]) {
    await page.goto("http://192.168.1.3:3000/#" + route);
    await page.waitForTimeout(180);
    const info = await check(route, width);
    if ([320, 390, 768, 1280].includes(width) && ["today", "habits", "insights"].includes(route)) {
      const name = `${width}-${route}`;
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: width !== 1280 });
      shots.push({ name, heat: info.heat, navLabels: info.labels.map((l) => l.t) });
    }
  }
  await page.goto("http://192.168.1.3:3000/#today");
  await page.getByRole("button", { name: "Time blocks" }).click();
  await page.waitForTimeout(120);
  await check("time", width);
  if (width === 768) await page.screenshot({ path: `${OUT}/768-time.png`, fullPage: true });
  await page.getByRole("button", { name: "Board" }).click();
  const fab = page.locator("#fab");
  if (await fab.isVisible()) await fab.click();
  else await page.getByRole("button", { name: "New task" }).click();
  await page.waitForTimeout(200);
  await check("dialog-task", width);
  if (width === 390 || width === 768) await page.screenshot({ path: `${OUT}/${width}-dialog.png` });
  const fabHidden = await page.evaluate(() => getComputedStyle(document.getElementById("fab")).display);
  findings.push({ label: "fab-while-dialog", width, fabHidden, note: "info" });
  await page.keyboard.press("Escape");
}

console.log(JSON.stringify({ findings: findings.filter((f) => f.note !== "info" || f.fabHidden !== "none"), shots, fabChecks: findings.filter((f) => f.label === "fab-while-dialog") }, null, 2));
await browser.close();
