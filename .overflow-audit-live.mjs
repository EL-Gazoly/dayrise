import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = "http://localhost:3001";
const OUT = "/tmp/dayrise-live";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
const page = await context.newPage();
page.setDefaultTimeout(8000);

async function ready() {
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  if (await page.getByRole("button", { name: "Start my day" }).count()) {
    await page.getByRole("button", { name: "Start my day" }).click();
    await page.waitForTimeout(400);
  }
}

await ready();
if (!(await page.locator(".habit, .heat").count())) {
  await page.goto(BASE + "/#habits");
  await page.waitForTimeout(300);
  if (await page.getByRole("button", { name: "Design your first habit" }).count()) {
    await page.getByRole("button", { name: "Design your first habit" }).click();
    await page.getByLabel("Habit", { exact: true }).fill("Read");
    await page.getByRole("button", { name: "Add habit" }).click();
    await page.waitForTimeout(400);
  }
}

const findings = [];
function add(item) { findings.push(item); }

async function measure(label, width, height) {
  const info = await page.evaluate(() => {
    const html = document.documentElement;
    window.scrollTo(9999, 0);
    const x = window.scrollX;
    window.scrollTo(0, 0);
    const vw = innerWidth, vh = innerHeight;
    const clipped = [...document.querySelectorAll("body *")].flatMap((el) => {
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || el.closest(".skip")) return [];
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return [];
      if (r.right > vw + 1 || r.left < -1) {
        return [{ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 70), left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), text: (el.textContent || "").trim().slice(0, 40) }];
      }
      return [];
    }).slice(0, 20);
    const navItems = [...document.querySelectorAll("#nav a, #nav button")].filter((el) => getComputedStyle(el).display !== "none").map((el) => {
      const r = el.getBoundingClientRect();
      const overflow = el.scrollWidth > el.clientWidth + 1;
      return { t: el.textContent.trim(), left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), overflow, sw: el.scrollWidth, cw: el.clientWidth };
    });
    const heat = document.querySelector(".heat")?.getBoundingClientRect();
    const heatText = [...document.querySelectorAll(".heat text")].map((t) => {
      const r = t.getBoundingClientRect();
      return { t: t.textContent, w: +r.width.toFixed(1), h: +r.height.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1) };
    });
    const fab = document.getElementById("fab");
    const fabR = fab && getComputedStyle(fab).display !== "none" ? fab.getBoundingClientRect() : null;
    const hits = [];
    if (fabR) {
      for (const el of document.querySelectorAll("button, a, input, .prompt, .card, .quick, .hab")) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        const overlap = !(r.right < fabR.left || r.left > fabR.right || r.bottom < fabR.top || r.top > fabR.bottom);
        if (overlap && el !== fab && !fab.contains(el)) hits.push({ t: (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 40), top: +r.top.toFixed(1) });
      }
    }
    const nav = document.getElementById("nav")?.getBoundingClientRect();
    const navHits = [];
    if (nav && getComputedStyle(document.getElementById("nav")).position === "fixed") {
      for (const el of document.querySelectorAll("button, a, input, .card, .quick, .prompt")) {
        if (el.closest("#nav") || el.closest("dialog")) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.bottom < 0 || r.top > vh) continue;
        const overlap = !(r.right < nav.left || r.left > nav.right || r.bottom < nav.top || r.top > nav.bottom);
        if (overlap) navHits.push((el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40));
      }
    }
    const cols = document.querySelector(".cols");
    const prompt = document.querySelector(".prompt");
    const dialog = document.querySelector("dialog[open]");
    return {
      x, sw: html.scrollWidth, cw: html.clientWidth, vw, vh,
      clipped,
      navItems,
      heat: heat && { left: +heat.left.toFixed(1), right: +heat.right.toFixed(1), w: +heat.width.toFixed(1), h: +heat.height.toFixed(1) },
      heatText,
      fab: fabR && { display: getComputedStyle(fab).display, top: +fabR.top.toFixed(1), left: +fabR.left.toFixed(1) },
      fabHits: hits.slice(0, 8),
      navHits: navHits.slice(0, 8),
      cols: cols && getComputedStyle(cols).gridTemplateColumns,
      promptPad: prompt && getComputedStyle(prompt).paddingRight,
      dialog: dialog && (() => { const r = dialog.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width }; })(),
      searchVisible: [...document.querySelectorAll("#nav button")].some((b) => /Search/.test(b.textContent) && getComputedStyle(b).display !== "none"),
    };
  });
  if (info.x > 0 || info.sw > info.cw + 0.5) add({ kind: "page-scroll", label, width, height, x: info.x, sw: info.sw, cw: info.cw });
  if (info.clipped.length) add({ kind: "clipped", label, width, clipped: info.clipped });
  if (info.heat && (info.heat.right > info.vw + 1 || info.heat.left < -1)) add({ kind: "heat-overflow", label, width, heat: info.heat });
  if (info.heatText.some((t) => t.h < 8 || t.right > info.vw + 1 || t.left < -1)) add({ kind: "heat-labels", label, width, heatText: info.heatText });
  if (info.navItems.some((n) => n.overflow || n.right > info.vw + 1 || n.left < -1)) add({ kind: "nav", label, width, navItems: info.navItems });
  if (info.fabHits.length) add({ kind: "fab-overlap", label, width, height, hits: info.fabHits, fab: info.fab });
  if (info.navHits.length) add({ kind: "nav-overlap", label, width, height, hits: info.navHits });
  if (width <= 899 && !info.searchVisible) add({ kind: "no-search", label, width });
  if (info.dialog && (info.dialog.right > info.vw + 1 || info.dialog.left < -1 || info.dialog.bottom > info.vh + 1)) add({ kind: "dialog-overflow", label, width, dialog: info.dialog });
  return info;
}

const shots = [];
const sizes = [
  [320, 568],
  [360, 740],
  [390, 844],
  [685, 414],
  [768, 1024],
  [900, 800],
  [1280, 900],
];

for (const [width, height] of sizes) {
  await page.setViewportSize({ width, height });
  for (const route of ["today", "habits", "goals", "life-list", "review", "insights"]) {
    await page.goto(BASE + "/#" + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(200);
    const undo = page.getByRole("button", { name: "Undo" });
    if (await undo.count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(50); }
    await page.evaluate(() => { const t = document.getElementById("toasts"); if (t?.matches(":popover-open")) t.hidePopover(); });
    const info = await measure(route, width, height);
    if (["today", "habits", "insights", "goals"].includes(route)) {
      const name = `${width}x${height}-${route}`;
      await page.screenshot({ path: `${OUT}/${name}.png` });
      shots.push(name);
    }
    if (route === "today") {
      await page.locator(".seg").getByRole("button", { name: "Time blocks" }).click();
      await page.waitForTimeout(150);
      await measure("time", width, height);
      if ([320, 685, 768].includes(width)) await page.screenshot({ path: `${OUT}/${width}x${height}-time.png` });
      await page.getByRole("button", { name: "Matrix" }).click();
      await page.waitForTimeout(150);
      await measure("matrix", width, height);
      if ([320, 768].includes(width)) await page.screenshot({ path: `${OUT}/${width}x${height}-matrix.png` });
      await page.getByRole("button", { name: "Board" }).click();
      const fab = page.locator("#fab");
      if (await fab.isVisible()) await fab.click();
      else await page.getByRole("button", { name: "New task" }).click();
      await page.waitForTimeout(250);
      const dinfo = await measure("dialog-task", width, height);
      const fabHidden = await page.evaluate(() => getComputedStyle(document.getElementById("fab")).display);
      if (width <= 899 && fabHidden !== "none") add({ kind: "fab-on-dialog", width, fabHidden });
      if ([320, 390, 685, 768].includes(width)) await page.screenshot({ path: `${OUT}/${width}x${height}-dialog.png` });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }
    if (route === "habits" && [320, 390, 685].includes(width)) {
      await page.screenshot({ path: `${OUT}/${width}x${height}-habits-full.png`, fullPage: true });
    }
  }
}

writeFileSync(`${OUT}/findings.json`, JSON.stringify({ findings, shots }, null, 2));
console.log(JSON.stringify({ count: findings.length, findings }, null, 2));
await browser.close();
