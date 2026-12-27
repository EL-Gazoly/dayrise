import { expect, test, type Browser, type Page } from "@playwright/test";
import { Pool } from "pg";
import { card, quickAdd } from "./helpers";

/** Real browsers, the production build and Postgres. Empties the tables at TEST_DATABASE_URL. */
const url = process.env.TEST_DATABASE_URL, base = "http://localhost:3218", code = "correct horse battery";
test.skip(!url, "Set TEST_DATABASE_URL to run the sync tests");
test.describe.configure({ mode: "serial" });

let pool: Pool;
test.beforeAll(() => { pool = new Pool({ connectionString: url }); });
test.afterAll(() => pool?.end());
test.beforeEach(async () => { await pool.query("truncate records, sync_state, login_attempts"); });

async function device(browser: Browser) {
  const context = await browser.newContext({ baseURL: base }), page = await context.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto("/");
  return page;
}
async function unlock(page: Page, passcode = code) { await page.getByLabel("Passcode").fill(passcode); await page.getByRole("button", { name: "Unlock" }).click(); }
async function first(browser: Browser) { const page = await device(browser); await unlock(page); await page.getByRole("button", { name: "Start empty" }).click(); return page; }
const stored = async () => (await pool.query("select data->>'title' as t from records where kind = 'task' and data->>'del' is null order by 1")).rows.map((r) => r.t);
const refresh = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event("online")); });

test("passcode, then the same planner on a second device", async ({ browser }) => {
  const a = await device(browser);
  await unlock(a, "wrong passcode"); await expect(a.getByRole("alert").filter({ hasText: "isn’t right" })).toBeVisible();
  await unlock(a); await a.getByRole("button", { name: "Start empty" }).click();
  await quickAdd(a, "From A"); await expect.poll(stored).toEqual(["From A"]);
  const b = await device(browser); await unlock(b);
  await expect(card(b, "From A")).toHaveCount(1);
  await expect(b.locator("dialog")).toHaveCount(0); // no setup screen: the planner already exists
  await quickAdd(b, "From B"); await expect.poll(stored).toEqual(["From A", "From B"]);
  await refresh(a); await expect(card(a, "From B")).toHaveCount(1);
});

test("offline changes survive a reload and sync on reconnect", async ({ browser }) => {
  const a = await first(browser);
  await a.waitForFunction(() => navigator.serviceWorker?.ready.then((r) => !!r.active)); await a.reload();
  await a.context().setOffline(true);
  await quickAdd(a, "On the train"); await a.waitForTimeout(1500);
  expect(await stored()).toEqual([]);
  // Playwright stops simulating "offline" while a page closes, so the first task may be sent here. The second can't be.
  await a.reload(); await expect(card(a, "On the train")).toHaveCount(1);
  await quickAdd(a, "In the tunnel"); await a.waitForTimeout(1500);
  expect(await stored()).not.toContain("In the tunnel");
  await a.getByRole("button", { name: /Settings/ }).click(); await expect(a.getByRole("dialog")).toContainText("waiting to sync"); await a.keyboard.press("Escape");
  await a.context().setOffline(false);
  await expect.poll(stored).toEqual(["In the tunnel", "On the train"]);
});

test("locking removes this browser's copy and keeps the database", async ({ browser }) => {
  const a = await first(browser); await quickAdd(a, "Private");
  await a.getByRole("button", { name: /Settings/ }).click(); await a.getByRole("button", { name: "Lock this device" }).click();
  await expect(a.getByLabel("Passcode")).toBeVisible();
  const left = await a.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const q = indexedDB.open("dayrise-v1"); q.onsuccess = () => res(q.result); });
    const kept = await new Promise<unknown>((res) => { const q = db.transaction("kv").objectStore("kv").getAll(); q.onsuccess = () => res(q.result); });
    return JSON.stringify([{ ...localStorage }, kept]);
  });
  expect(left).not.toContain("Private");
  expect(await stored()).toEqual(["Private"]);
  await a.reload(); await expect(a.getByLabel("Passcode")).toBeVisible();
  await unlock(a); await expect(card(a, "Private")).toHaveCount(1);
});

test("the app keeps working while the database fails, and says so", async ({ browser }) => {
  const a = await first(browser); await a.route("**/api/sync", (r) => r.fulfill({ status: 500, json: { error: "database" } }));
  await quickAdd(a, "Kept"); await expect(a.getByRole("button", { name: "Settings, sync needs attention" })).toBeVisible();
  await expect(card(a, "Kept")).toHaveCount(1);
  await a.unroute("**/api/sync"); await expect.poll(stored, { timeout: 15000 }).toEqual(["Kept"]);
});
