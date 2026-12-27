import { chromium } from "@playwright/test";

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page.waitForTimeout(400);
if (await page.getByRole("button", { name: "Start empty" }).count()) await page.getByRole("button", { name: "Start empty" }).click();
await page.locator("#quick").fill("Toast");
await page.locator("#quick").press("Enter");
await page.waitForTimeout(400);
const info = await page.evaluate(() => {
  const t = document.getElementById("toasts");
  const n = document.getElementById("nav");
  const f = document.getElementById("fab");
  const cs = getComputedStyle(t);
  return {
    toast: t.getBoundingClientRect(),
    nav: n.getBoundingClientRect(),
    fab: f.getBoundingClientRect(),
    toastCS: { position: cs.position, inset: cs.inset, bottom: cs.bottom, top: cs.top, left: cs.left, transform: cs.transform, translate: cs.translate },
    popover: t.matches(":popover-open"),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: "/tmp/dayrise-shots3/390-toast.png" });

await page.setViewportSize({ width: 685, height: 800 });
await page.goto("http://localhost:3000/#today");
await page.waitForTimeout(200);
await page.screenshot({ path: "/tmp/dayrise-shots3/685-today.png", fullPage: true });
await page.goto("http://localhost:3000/#insights");
await page.waitForTimeout(200);
await page.screenshot({ path: "/tmp/dayrise-shots3/685-insights.png", fullPage: true });

// dialog + scrollbar
await page.setViewportSize({ width: 1280, height: 500 });
await page.goto("http://localhost:3000/#today");
await page.getByRole("button", { name: "New task" }).click();
await page.waitForTimeout(200);
const dlg = await page.evaluate(() => ({
  inner: innerWidth,
  client: document.documentElement.clientWidth,
  htmlSW: document.documentElement.scrollWidth,
  dialog: document.querySelector("dialog").getBoundingClientRect(),
}));
console.log("dialog", JSON.stringify(dlg));
await browser.close();
