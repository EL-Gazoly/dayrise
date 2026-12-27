import { chromium } from "playwright";

const chrome = process.env.CHROME;
const host = process.env.HOST || "http://127.0.0.1:3000";
const widths = (process.env.WIDTHS || "320,360,375,390,412,430,685").split(",").map(Number);

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const results = [];

for (const w of widths) {
  const context = await browser.newContext({
    viewport: { width: w, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  try {
    await page.goto(`${host}/?v=ovf-${w}`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForSelector("#nav, dialog", { timeout: 15000 });
    const startEmpty = page.getByRole("button", { name: "Start empty" });
    if (await startEmpty.isVisible().catch(() => false)) {
      await startEmpty.click();
      await page.locator("dialog").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
    }
    const settings = page.locator("#nav").getByText("Settings", { exact: true }).first();
    await settings.click();
    await page.locator("dialog h2", { hasText: "Settings" }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(500);
    const data = await page.evaluate(() => {
      const d = document.querySelector("dialog");
      const db = document.querySelector(".db");
      const vw = window.innerWidth;
      const overflowers = [];
      const walk = (el) => {
        if (!(el instanceof HTMLElement)) return;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) {
          overflowers.push({
            tag: el.tagName,
            cls: String(el.className || "").slice(0, 90),
            left: +r.left.toFixed(1),
            right: +r.right.toFixed(1),
            w: +r.width.toFixed(1),
            text: (el.innerText || "").replace(/\s+/g, " ").slice(0, 50),
          });
        }
        for (const c of el.children) walk(c);
      };
      if (d) walk(d);
      const box = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          left: +r.left.toFixed(1),
          right: +r.right.toFixed(1),
          w: +r.width.toFixed(1),
          sw: el.scrollWidth,
          cw: el.clientWidth,
          sl: el.scrollLeft,
          overflowX: cs.overflowX,
          overflowY: cs.overflowY,
          width: cs.width,
          maxWidth: cs.maxWidth,
          transform: cs.transform,
        };
      };
      if (db) db.scrollLeft = 40;
      if (d) d.scrollLeft = 40;
      return {
        vw,
        docScroll: document.documentElement.scrollWidth,
        bodyScroll: document.body.scrollWidth,
        dialog: box(d),
        db: box(db),
        afterPan: { dbSl: db?.scrollLeft ?? null, dSl: d?.scrollLeft ?? null },
        overflowers: overflowers.slice(0, 25),
        cssHas100vw: [...document.styleSheets].some((s) => {
          try {
            return [...s.cssRules].some((r) => r.cssText.includes("100vw"));
          } catch {
            return false;
          }
        }),
        title: d?.querySelector("h2")?.textContent || null,
      };
    });
    results.push({ w, ...data });
    console.error("done", w, "overflowers", data.overflowers.length, "db", data.db?.sw, data.db?.cw, "100vw", data.cssHas100vw);
  } catch (e) {
    results.push({ w, error: String(e) });
    console.error("fail", w, e);
  }
  await context.close();
}

console.log(JSON.stringify(results, null, 2));
await browser.close();
