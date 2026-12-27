import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3000";
const OUT = "/tmp/dayrise-shots2";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(400);
if (await page.getByRole("button", { name: "Start my day" }).count()) await page.getByRole("button", { name: "Start my day" }).click();
await page.waitForTimeout(300);

await page.goto(BASE + "/#habits");
await page.getByRole("button", { name: "Design your first habit" }).click();
await page.getByLabel("Habit", { exact: true }).fill("Read");
await page.getByRole("button", { name: "Add habit" }).click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "History" }).click();
await page.waitForTimeout(300);

const report = [];
for (const width of [320, 340, 360, 390, 700, 768, 899, 900, 1024, 1199, 1280]) {
  await page.setViewportSize({ width, height: 800 });
  for (const route of ["today", "habits", "insights"]) {
    await page.goto(BASE + "/#" + route);
    await page.waitForTimeout(200);
    if (route === "habits") {
      const h = page.getByRole("button", { name: "History" });
      if (await h.count()) await h.click();
      await page.waitForTimeout(150);
    }
    const info = await page.evaluate(() => {
      const html = document.documentElement;
      window.scrollTo(9999, 0);
      const x = window.scrollX;
      window.scrollTo(0, 0);
      const heat = document.querySelector(".heat");
      const scroll = document.querySelector(".scroll");
      const wk = document.querySelector(".wk");
      const nav = document.getElementById("nav");
      return {
        x,
        htmlSW: html.scrollWidth,
        clientW: html.clientWidth,
        inner: innerWidth,
        heat: heat && { w: heat.getBoundingClientRect().width, min: getComputedStyle(heat).minWidth },
        scroll: scroll && { client: scroll.clientWidth, scroll: scroll.scrollWidth, overflow: getComputedStyle(scroll).overflowX },
        wk: wk && { w: wk.getBoundingClientRect().width, right: wk.getBoundingClientRect().right, sw: wk.scrollWidth },
        nav: nav && { w: nav.getBoundingClientRect().width, right: nav.getBoundingClientRect().right, sw: nav.scrollWidth },
      };
    });
    report.push({ width, route, ...info });
    if (width === 320 || width === 768) {
      await page.screenshot({ path: `${OUT}/${width}-${route}.png`, fullPage: true });
    }
  }
}

// bottom overlap check
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + "/#today");
await page.waitForTimeout(200);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(150);
await page.screenshot({ path: `${OUT}/390-today-bottom.png` });
const bottom = await page.evaluate(() => {
  const nav = document.getElementById("nav").getBoundingClientRect();
  const fab = document.getElementById("fab").getBoundingClientRect();
  const last = [...document.querySelectorAll("#view *")].filter((e) => e.getBoundingClientRect().height > 0).at(-1);
  const lr = last.getBoundingClientRect();
  return { navTop: nav.top, fab, last: { tag: last.tagName, cls: last.className, bottom: lr.bottom, text: last.textContent?.slice(0, 40) }, pad: getComputedStyle(document.getElementById("app")).paddingBottom };
});

await page.setViewportSize({ width: 768, height: 1024 });
await page.goto(BASE + "/#today");
await page.getByRole("button", { name: "Settings" }).click();
await page.waitForTimeout(200);
const fabOpen = await page.evaluate(() => {
  const fab = document.getElementById("fab");
  const d = document.querySelector("dialog");
  return { fabDisplay: getComputedStyle(fab).display, fab: fab.getBoundingClientRect(), dialog: d.getBoundingClientRect(), nav: document.getElementById("nav").getBoundingClientRect() };
});
await page.screenshot({ path: `${OUT}/768-settings.png` });

console.log(JSON.stringify({ report, bottom, fabOpen }, null, 2));
await browser.close();
