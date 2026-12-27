import { expect, type Page } from "@playwright/test";

/** Opens the app at a fixed time. 2026-03-11 is a Wednesday. */
export async function start(page: Page, o: { samples?: boolean; at?: string } = {}) {
  await page.clock.install({ time: new Date(o.at ?? "2026-03-11T14:00:00") });
  await page.goto("/");
  await page.getByRole("button", { name: o.samples ? "Start my day" : "Start empty" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
}
export async function quickAdd(page: Page, ...titles: string[]) {
  for (const t of titles) { await page.locator("#quick").fill(t); await page.locator("#quick").press("Enter"); }
}
export const zone = (page: Page, z: string) => page.locator(`#view [data-drop="${z}"]`);
export const card = (page: Page, title: string) => page.locator("#view [data-card]").filter({ hasText: title });
export const titles = (page: Page, z: string) => zone(page, z).locator("[data-card] .t > span:first-child").allTextContents();
export async function box(l: ReturnType<Page["locator"]>) { await l.evaluate((e) => e.scrollIntoView({ block: "center" })); return (await l.boundingBox())!; }
/** Mouse drag. `at` is where in the target to let go, as fractions of its size. */
export async function drag(page: Page, from: ReturnType<Page["locator"]>, to: ReturnType<Page["locator"]>, at = [0.5, 0.5]) {
  const a = await box(from), b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 14); await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + 20, { steps: 3 });
  await page.mouse.move(b.x + b.width * at[0], b.y + b.height * at[1], { steps: 8 }); await page.mouse.up();
}
