import { mkdirSync } from "node:fs";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

const LOG_KEY = "pd.log.v1";
// Set SCREENSHOT_DIR to save 390px screenshots of the confirm and done screens.
const SHOTS = process.env.SCREENSHOT_DIR;

const logCount = (page: Page) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? "[]") as unknown[]).length, LOG_KEY);

const externalRequests = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost" && !["data:", "blob:"].includes(u.protocol)) seen.push(r.url());
  });
  return seen;
};

/** A context without Web Share, so the button falls back to the clipboard. */
async function senderContext(browser: Browser, baseURL: string): Promise<BrowserContext> {
  const ctx = await browser.newContext({ baseURL });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL).origin });
  await ctx.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
  });
  return ctx;
}

async function makeLinkThroughUi(page: Page): Promise<string> {
  await page.goto("./#/u/sample");
  await expect(page.getByText("1 / 4")).toBeVisible();
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.getByText("2 / 4")).toBeVisible();
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.getByText("3 / 4")).toBeVisible();
  await page.goto("./#/");
  await page.getByRole("button", { name: "別の端末に引き継ぐ" }).click();
  await expect(page.getByText("リンクをコピーしました")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain("#import=");
  expect(await page.getByTestId("import-link").inputValue()).toBe(link);
  return link;
}

test("a link made on one device imports on another, and can be undone", async ({ browser, baseURL }) => {
  const base = baseURL ?? "http://localhost:4173/";
  const sender = await senderContext(browser, base);
  const a = await sender.newPage();
  const link = await makeLinkThroughUi(a);
  if (SHOTS) await a.screenshot({ path: `${SHOTS}/share-home.png`, fullPage: true });
  const sent = await logCount(a);
  expect(sent).toBeGreaterThan(0);

  const receiver = await browser.newContext({
    baseURL: base,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const b = await receiver.newPage();
  const external = externalRequests(b);
  await b.goto(link);
  await expect(b.getByRole("heading", { name: "学習記録の取り込み" })).toBeVisible();
  await expect(b.getByText(`${sent}件の記録を追加します`)).toBeVisible();
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await b.screenshot({ path: `${SHOTS}/import-confirm-390.png` });
  }
  const box = await b.getByRole("button", { name: "取り込む" }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await b.getByRole("button", { name: "取り込む" }).click();
  await expect(b.getByRole("heading", { name: "取り込みました" })).toBeVisible();
  await expect(b.getByText(`${sent}件の記録を追加しました`)).toBeVisible();
  expect(await logCount(b)).toBe(sent);
  if (SHOTS) await b.screenshot({ path: `${SHOTS}/import-done-390.png` });

  await b.getByRole("button", { name: "取り消す" }).click();
  await expect(b.getByRole("heading", { name: "取り消しました" })).toBeVisible();
  expect(await logCount(b)).toBe(0);
  await b.reload();
  await expect(b.getByText(`${sent}件の記録を追加します`)).toBeVisible();
  expect(await logCount(b)).toBe(0);

  // Import again, then open the same link once more: nothing is added, and the screen says so.
  await b.getByRole("button", { name: "取り込む" }).click();
  await expect(b.getByText(`${sent}件の記録を追加しました`)).toBeVisible();
  await b.goto("./#/");
  // Let the import screen unmount first; two hash changes in one frame would reuse it.
  await expect(b.getByRole("heading", { name: "取り込みました" })).toHaveCount(0);
  await b.goto(link);
  await expect(b.getByText("追加する記録は0件です")).toBeVisible();
  await expect(b.getByText("すべてこの端末に取り込み済みです")).toBeVisible();
  await b.reload();
  expect(await logCount(b)).toBe(sent);
  await b.getByRole("button", { name: "ホームへ" }).click();
  await expect(b).toHaveURL(/#\/$/);

  expect(external).toEqual([]);
  await sender.close();
  await receiver.close();
});

test("a broken link shows a friendly message instead of crashing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./#import=xxx");
  await expect(page.getByRole("alert")).toContainText("読み込めませんでした");
  await expect(page.getByText("ファイルから取り込む")).toBeVisible();
  await page.goto("./#import=1z.AAAAAAAAAAAAAAAAAAAAAAAA");
  await expect(page.getByRole("alert")).toContainText("読み込めませんでした");
  expect(await logCount(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("a long log is offered as a file, and the file imports on another device", async ({
  browser,
  baseURL,
}) => {
  const base = baseURL ?? "http://localhost:4173/";
  const sender = await senderContext(browser, base);
  // Seed a log big enough that the link would pass 2,000 characters.
  await sender.addInitScript((key) => {
    if (localStorage.getItem(key)) return;
    const events = Array.from({ length: 120 }, (_, i) => ({
      schema_v: 1,
      event_id: `seed-${i}-${Math.random().toString(36).slice(2, 10)}`,
      device_id: "seed-device",
      seq: i + 1,
      unit_id: "1-1",
      item_id: null,
      variant_id: null,
      content_ver: null,
      type: "sim_action",
      payload: { n: Math.random() },
      // Just now: a log from 3+ days ago would open with おかえり (#12) instead of the home.
      device_ts: new Date(Date.now() - (120 - i) * 1000).toISOString(),
      tz: "Asia/Tokyo",
    }));
    localStorage.setItem(key, JSON.stringify(events));
  }, LOG_KEY);
  const a = await sender.newPage();
  await a.goto("./#/");
  await a.getByRole("button", { name: "別の端末に引き継ぐ" }).click();
  await expect(a.getByText("リンクにすると長くなりすぎます")).toBeVisible();
  const [download] = await Promise.all([
    a.waitForEvent("download"),
    a.getByText("ファイルに保存する").click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^protocol-dojo-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();

  const receiver = await browser.newContext({ baseURL: base });
  const b = await receiver.newPage();
  await b.goto("./#/");
  await b.getByRole("link", { name: "ファイルから取り込む" }).click();
  await b.locator('input[type="file"]').setInputFiles(file);
  await expect(b.getByText("120件の記録を追加します")).toBeVisible();
  await b.getByRole("button", { name: "取り込む" }).click();
  await expect(b.getByText("120件の記録を追加しました")).toBeVisible();
  expect(await logCount(b)).toBe(120);
  await sender.close();
  await receiver.close();
});
