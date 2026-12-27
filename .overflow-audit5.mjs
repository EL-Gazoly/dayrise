import { chromium } from "@playwright/test";

const BASE = "http://localhost:3000";
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 320, height: 700 } })).newPage();
await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(400);
if (await page.getByRole("button", { name: "Start empty" }).count()) await page.getByRole("button", { name: "Start empty" }).click();
await page.goto(BASE + "/#habits");
await page.getByRole("button", { name: "Design your first habit" }).click();
await page.getByLabel("Habit", { exact: true }).fill("Read");
await page.getByRole("button", { name: "Add habit" }).click();
await page.waitForTimeout(400);

const info = await page.evaluate(() => {
  const chain = [];
  let el = document.querySelector(".heat");
  while (el) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    chain.push({
      tag: el.tagName, id: el.id, cls: String(el.className || "").slice(0, 40),
      left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1),
      client: el.clientWidth, scroll: el.scrollWidth, scrollLeft: el.scrollLeft,
      ox: cs.overflowX, oy: cs.overflowY, minW: cs.minWidth, width: cs.width, display: cs.display,
    });
    el = el.parentElement;
  }
  return { vw: innerWidth, htmlSW: document.documentElement.scrollWidth, chain };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: "/tmp/dayrise-shots3/320-habits-heat.png" });
await browser.close();
