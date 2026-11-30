import { type Browser, expect, type Page, test } from "@playwright/test";
import { UNITS } from "./a11y/screens";

/** The first unit of the course, derived from content/units (L-208): U0 leads into it. */
const FIRST = UNITS.find((u) => u.required)?.id ?? "";

const LOG_KEY = "pd.log.v1";
// Set SCREENSHOT_DIR to save 390px screenshots (light and dark) of U0 and the dialog.
const SHOTS = process.env.SCREENSHOT_DIR;

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1";
const NO_WHY = /なぜ学ぶ|学ぶ理由/;

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "[]") as Ev[], LOG_KEY);

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Seed a log in which U0 and the first unit were just completed (once; reloads keep what the app wrote). */
async function seedAfter11(page: Page) {
  await page.addInitScript(
    ({ key, first }) => {
      if (localStorage.getItem(key)) return;
      const now = Date.now();
      const mk = (i: number, type: string, unit_id: string) => ({
        schema_v: 1,
        event_id: `seed-${i}`,
        device_id: "seed",
        seq: i,
        unit_id,
        item_id: null,
        variant_id: null,
        content_ver: 3,
        type,
        payload: {},
        device_ts: new Date(now - (10 - i) * 1000).toISOString(),
        tz: "Asia/Tokyo",
      });
      localStorage.setItem(
        key,
        JSON.stringify([
          mk(1, "unit_started", "u0"),
          mk(2, "unit_completed", "u0"),
          mk(3, "unit_started", first),
          mk(4, "unit_completed", first),
        ]),
      );
    },
    { key: LOG_KEY, first: FIRST },
  );
}

const cueHeading = (page: Page) => page.getByRole("heading", { name: "次は、いつ開きますか？" });
const a2hsHeading = (page: Page) =>
  page.getByRole("heading", { name: "ホーム画面に追加すると、記録が消えにくくなります" });

test("an empty app opens U0, and buttons alone lead into the first unit", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost" && u.protocol !== "data:") external.push(r.url());
  });
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: "この建物の機械室や屋上に、空調機があります。" }),
  ).toBeVisible();
  await expect(page.getByText("空気を整えて、各部屋に送る機械です。")).toBeVisible();
  await expect(page.getByText("部屋から空調機に戻ってくる空気です。")).toBeVisible();
  await expect(page.locator(".bld-air .vh")).toContainText("還気");
  expect(await events(page)).toEqual([]); // opening alone writes nothing
  expect(await page.evaluate(() => document.body.textContent)).not.toMatch(NO_WHY);
  expect(await page.locator("input, textarea").count()).toBe(0);

  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.getByRole("heading", { name: "これが空調機 AHU-1 です。" })).toBeVisible();
  await expect(page.getByText(/還気温度は、ふだん22℃前後です。/)).toBeVisible();
  // reload keeps the page
  await page.reload();
  await expect(page.getByRole("heading", { name: "これが空調機 AHU-1 です。" })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(`${FIRST} を始める`) }).click();
  await expect(page).toHaveURL(new RegExp(`#/u/${FIRST}$`));
  await expect(page.getByText("1 / 4")).toBeVisible();
  const log = await events(page);
  expect(log.some((e) => e.type === "unit_completed" && e.unit_id === "u0")).toBe(true);
  expect(external).toEqual([]);

  // U0 does not come back on the home
  await page.goto("./#/");
  await expect(page.locator(".home-dock .primary")).toContainText(FIRST);
});

test.describe("U0 at 320px", () => {
  test.use({ viewport: { width: 320, height: 568 } });
  test("no horizontal scroll on either page; the button is at least 48px tall", async ({ page }) => {
    await page.goto("./");
    expect(await noHorizontalScroll(page)).toBe(true);
    const next = page.getByRole("button", { name: "次へ" });
    await expect(next).toBeInViewport();
    expect((await next.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    await next.click();
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});

test.describe("after the first unit", () => {
  test("the cue picker shows once; a choice is stored and it does not come back", async ({ page }) => {
    await seedAfter11(page);
    await page.goto("./");
    await expect(cueHeading(page)).toBeVisible();
    expect(await page.evaluate(() => document.body.textContent)).not.toMatch(NO_WHY);
    for (const label of ["通勤電車で", "昼休みに", "コーヒーを淹れたら", "寝る前", "自分で書く"]) {
      const b = page.getByRole("button", { name: label });
      await expect(b).toBeVisible();
      expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    }
    await page.getByRole("button", { name: "通勤電車で" }).click();
    await expect(page.getByText("次に開くきっかけを「通勤電車で」にしました。")).toBeVisible();
    await expect(a2hsHeading(page)).toHaveCount(0); // not an iPhone
    await page.getByRole("button", { name: "閉じる" }).click();
    await expect(page.locator(".cue-dialog")).toHaveCount(0);
    const set = (await events(page)).filter((e) => e.type === "trigger_set");
    expect(set.map((e) => e.payload)).toEqual([{ cue: "commute", label: "通勤電車で" }]);

    await page.reload();
    await expect(page.locator(".home-dock .primary")).toBeVisible();
    await expect(cueHeading(page)).toHaveCount(0);
  });

  test("「自分で書く」 stores the typed cue", async ({ page }) => {
    await seedAfter11(page);
    await page.goto("./");
    await page.getByRole("button", { name: "自分で書く" }).click();
    await page.getByLabel("いつ・何のあとに開きますか").fill("朝の点検のあと");
    await page.getByRole("button", { name: "決める", exact: true }).click();
    await expect(page.getByText("次に開くきっかけを「朝の点検のあと」にしました。")).toBeVisible();
    const set = (await events(page)).filter((e) => e.type === "trigger_set");
    expect(set.map((e) => e.payload)).toEqual([{ cue: "custom", label: "朝の点検のあと" }]);
  });

  test("「あとで決める」 closes it for good", async ({ page }) => {
    await seedAfter11(page);
    await page.goto("./");
    await page.getByRole("button", { name: "あとで決める" }).click();
    await expect(page.locator(".cue-dialog")).toHaveCount(0);
    expect((await events(page)).some((e) => e.type === "trigger_skipped")).toBe(true);
    await page.reload();
    await expect(page.locator(".home-dock .primary")).toBeVisible();
    await expect(cueHeading(page)).toHaveCount(0);
  });
});

async function phone(browser: Browser, baseURL: string, userAgent: string, standalone = false) {
  const ctx = await browser.newContext({
    baseURL,
    userAgent,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  if (standalone)
    await ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "standalone", { value: true, configurable: true });
    });
  const page = await ctx.newPage();
  await seedAfter11(page);
  return { ctx, page };
}

test.describe("add to home screen", () => {
  test("only Safari on an iPhone, not from the home screen, sees the guide", async ({ browser, baseURL }) => {
    const base = baseURL ?? "http://localhost:4173/";

    const safari = await phone(browser, base, IPHONE_SAFARI);
    await safari.page.goto("./");
    await safari.page.getByRole("button", { name: "昼休みに" }).click();
    await expect(a2hsHeading(safari.page)).toBeVisible();
    await expect(safari.page.getByText("「ホーム画面に追加」を選びます。", { exact: false })).toBeVisible();
    await safari.ctx.close();

    // 「あとで決める」 still shows the guide on Safari
    const later = await phone(browser, base, IPHONE_SAFARI);
    await later.page.goto("./");
    await later.page.getByRole("button", { name: "あとで決める" }).click();
    await expect(a2hsHeading(later.page)).toBeVisible();
    await later.ctx.close();

    const installed = await phone(browser, base, IPHONE_SAFARI, true);
    await installed.page.goto("./");
    await installed.page.getByRole("button", { name: "昼休みに" }).click();
    await expect(installed.page.getByText("次に開くきっかけを「昼休みに」にしました。")).toBeVisible();
    await expect(a2hsHeading(installed.page)).toHaveCount(0);
    await installed.ctx.close();

    const chrome = await phone(browser, base, IPHONE_CHROME);
    await chrome.page.goto("./");
    await chrome.page.getByRole("button", { name: "昼休みに" }).click();
    await expect(chrome.page.getByText("次に開くきっかけを「昼休みに」にしました。")).toBeVisible();
    await expect(a2hsHeading(chrome.page)).toHaveCount(0);
    await chrome.ctx.close();
  });
});

test.describe("screenshots", () => {
  test.skip(!SHOTS, "set SCREENSHOT_DIR to save screenshots");
  for (const scheme of ["light", "dark"] as const) {
    test(`U0 and the dialog (${scheme})`, async ({ browser, baseURL }, info) => {
      test.skip(info.project.name !== "phone", "once is enough");
      const base = baseURL ?? "http://localhost:4173/";
      const opts = {
        baseURL: base,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: scheme,
      };
      const ctx = await browser.newContext(opts);
      const p = await ctx.newPage();
      await p.goto("./");
      await expect(p.getByRole("button", { name: "次へ" })).toBeVisible();
      await p.screenshot({ path: `${SHOTS}/u0-1-${scheme}.png` });
      await p.getByRole("button", { name: "次へ" }).click();
      await expect(p.getByRole("button", { name: new RegExp(`${FIRST} を始める`) })).toBeVisible();
      await p.screenshot({ path: `${SHOTS}/u0-2-${scheme}.png` });
      await ctx.close();

      const ctx2 = await browser.newContext({ ...opts, userAgent: IPHONE_SAFARI });
      const q = await ctx2.newPage();
      await seedAfter11(q);
      await q.goto("./");
      await expect(cueHeading(q)).toBeVisible();
      await q.screenshot({ path: `${SHOTS}/cue-${scheme}.png` });
      await q.getByRole("button", { name: "自分で書く" }).click();
      await q.getByLabel("いつ・何のあとに開きますか").fill("朝の点検のあと");
      await q.screenshot({ path: `${SHOTS}/cue-own-${scheme}.png` });
      await q.getByRole("button", { name: "コーヒーを淹れたら" }).click();
      await expect(a2hsHeading(q)).toBeVisible();
      await q.screenshot({ path: `${SHOTS}/a2hs-${scheme}.png` });
      await ctx2.close();
    });
  }
});
