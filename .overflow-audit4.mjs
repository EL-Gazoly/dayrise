import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = "http://localhost:3000";
const OUT = "/tmp/dayrise-shots3";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 320, height: 700 } })).newPage();
await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(400);
if (await page.getByRole("button", { name: "Start my day" }).count()) await page.getByRole("button", { name: "Start my day" }).click();
await page.waitForTimeout(300);

const boxes = {};
async function measure(name) {
  boxes[name] = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    return {
      vw: innerWidth,
      htmlSW: document.documentElement.scrollWidth,
      heat: pick(".heat"),
      scroll: pick(".scroll"),
      wrap: pick(".wrap"),
      toast: pick("#toasts"),
      nav: pick("#nav"),
      fab: pick("#fab"),
      seg: pick(".seg"),
      pagehead: pick(".pagehead .wrap"),
      goalsBtns: pick(".pagehead .row"),
      time: pick(".time"),
      tl: pick(".tl"),
      hr: pick(".tl .hr span"),
    };
  });
}

await page.goto(BASE + "/#habits");
await page.waitForTimeout(200);
if (await page.getByRole("button", { name: "Design your first habit" }).count()) {
  await page.getByRole("button", { name: "Design your first habit" }).click();
  await page.getByLabel("Habit", { exact: true }).fill("Read");
  await page.getByRole("button", { name: "Add habit" }).click();
  await page.waitForTimeout(250);
}
await measure("habits-320");
await page.screenshot({ path: `${OUT}/320-habits-view.png` });

await page.goto(BASE + "/#goals");
await page.waitForTimeout(200);
await measure("goals-320");
await page.screenshot({ path: `${OUT}/320-goals-view.png` });

await page.goto(BASE + "/#today");
await page.getByRole("button", { name: "Time blocks" }).click();
await page.waitForTimeout(200);
await measure("time-320");
await page.screenshot({ path: `${OUT}/320-time-view.png` });

await page.getByRole("button", { name: "Matrix" }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/320-matrix-view.png` });

await page.setViewportSize({ width: 390, height: 844 });
await page.goto(BASE + "/#today");
await page.waitForTimeout(200);
await page.evaluate(() => {
  const t = document.getElementById("toasts");
});
// trigger a toast
await page.locator("#quick").fill("Toast check");
await page.locator("#quick").press("Enter");
await page.waitForTimeout(300);
await measure("today-390-toast");
await page.screenshot({ path: `${OUT}/390-toast.png` });

await page.setViewportSize({ width: 768, height: 1024 });
await page.goto(BASE + "/#today");
await page.waitForTimeout(200);
await page.locator("#quick").fill("Toast tablet");
await page.locator("#quick").press("Enter");
await page.waitForTimeout(300);
await measure("today-768-toast");
await page.screenshot({ path: `${OUT}/768-toast.png` });

console.log(JSON.stringify(boxes, null, 2));
await browser.close();
