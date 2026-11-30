import { expect, type Page, test } from "@playwright/test";

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);
const bodyText = (page: Page) => page.evaluate(() => document.body.textContent ?? "");
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Anything that would tell the learner how long they were away or how much is waiting. */
const FORBIDDEN = /連続|日ぶり|日空い|日間|期限切れ|ストリーク|\d+\s*件|\d+\s*日/;

const DAY = 86_400_000;
/** The day the seeded learning happened: 2026-11-02 09:00 in Tokyo. */
const T0 = Date.parse("2026-11-02T09:00:00+09:00");

/** Seed the log once, before the app starts: `[type, unit_id, minutes after T0, payload?]`. */
async function seed(page: Page, rows: [string, string | null, number, Record<string, unknown>?][]) {
  await page.addInitScript(
    ({ rows, t0 }) => {
      if (localStorage.getItem("pd.log.v1")) return;
      const evs = rows.map(([type, unit_id, min, payload], i) => {
        const t = new Date(t0 + min * 60_000 + 9 * 3_600_000).toISOString().slice(0, 19);
        return {
          schema_v: 1,
          event_id: `seed-${i}`,
          device_id: "seed",
          seq: i + 1,
          unit_id,
          item_id: null,
          variant_id: null,
          content_ver: 2,
          type,
          payload: payload ?? {},
          device_ts: `${t}+09:00`,
          tz: "Asia/Tokyo",
        };
      });
      localStorage.setItem("pd.log.v1", JSON.stringify(evs));
    },
    { rows, t0: T0 },
  );
}

const learned = (
  id: string,
  term: string,
  min: number,
): [string, string, number, Record<string, unknown>?][] => [
  ["unit_started", id, min],
  ["check_answer", id, min + 2, { correct: true, fixed: true }],
  ["term_added", id, min + 3, { term_id: term, mode: "chip" }],
  ["unit_completed", id, min + 4],
];

const BASE: [string, string | null, number, Record<string, unknown>?][] = [
  ["unit_started", "u0", 0],
  ["unit_completed", "u0", 1],
  ...learned("1-4", "T4-WORDORDER-01", 2),
  ["trigger_set", null, 8, { cue: "commute", label: "通勤電車で" }],
  ...learned("1-5", "T1-POINTADDR-01", 10),
  // 1-6 was left at step 2
  ["unit_started", "1-6", 20],
  ["step_entered", "1-6", 20, { step: 1 }],
  ["step_entered", "1-6", 21, { step: 2 }],
];

test.describe("おかえり", () => {
  test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Tokyo" });

  test("moving the clock 3+ days on shows おかえり without any day count", async ({ page }) => {
    await page.clock.install({ time: T0 + 30 * 60_000 });
    await seed(page, BASE);
    await page.goto("./");
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toHaveCount(0);

    await page.clock.setSystemTime(T0 + 2 * DAY);
    await page.reload();
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toHaveCount(0);

    await page.clock.setSystemTime(T0 + 6 * DAY);
    await page.reload();
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toBeVisible();
    expect(await bodyText(page)).not.toMatch(FORBIDDEN);
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(page.getByText("ウォームアップ（記録に数えません）")).toBeVisible();
    await expect(page.locator(".wb-cue")).toContainText("通勤電車で");
    await expect(page.locator(".wb-next")).toContainText("さっきの問い");
    await expect(page.locator(".wb-next")).toContainText("1-6");

    // the warm-up counts for nothing
    await page.locator(".rv-choice").first().click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".rv-result")).toBeVisible();
    const evs = await events(page);
    expect(evs.filter((e) => e.type === "warmup_answer")).toHaveLength(1);
    expect(evs.some((e) => e.type === "review_answer")).toBe(false);

    // choose the きっかけ again on the same screen
    await page.getByRole("button", { name: "選び直す" }).click();
    await page.getByRole("button", { name: "昼休みに" }).click();
    await expect(page.getByText("次に開くきっかけを「昼休みに」にしました。")).toBeVisible();
    expect(await bodyText(page)).not.toMatch(FORBIDDEN);

    // continue: the unit resumes at the head of the step it was left at
    await page.getByRole("link", { name: /続き：1-6/ }).click();
    await expect(page.locator(".unit")).toHaveAttribute("data-step", "2");
    await page.goto("./#/");
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toHaveCount(0);
    await expect(page.locator(".home-recap")).toContainText("さっきの問い");
  });
});

test.describe("ふりかえり日", () => {
  test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Tokyo" });

  test("a week later: mixed review, a check that never sends the pasted text, a forecast", async ({
    page,
  }) => {
    const sent: string[] = [];
    page.on("request", (r) => sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`));
    // 7 days later, and opened yesterday too (so it is not おかえり)
    await page.clock.install({ time: T0 + 7 * DAY + 60 * 60_000 });
    await seed(page, [...BASE, ["quick_done", null, 6 * 24 * 60, {}]]);
    await page.goto("./");
    const card = page.locator('[data-card="reflection"]');
    await expect(card).toContainText("今日はふりかえりの日です");
    expect(await bodyText(page)).not.toMatch(FORBIDDEN);
    await card.getByRole("link", { name: "ふりかえりを始める" }).click();

    // 1/3 混ぜた復習: two questions
    await expect(page.locator(".rf-kicker")).toContainText("1 / 3");
    for (let i = 0; i < 2; i++) {
      await page.locator(".rv-choice").first().click();
      await page.getByRole("button", { name: "たぶんで決定" }).click();
      await page.locator(".rv-result").getByRole("button", { name: "次へ" }).click();
    }
    const reviews = (await events(page)).filter((e) => e.type === "review_answer");
    expect(reviews).toHaveLength(2);
    expect(new Set(reviews.map((e) => e.payload.axis)).size).toBe(2);
    expect(reviews.every((e) => e.payload.mode === "reflection")).toBe(true);

    // 2/3 点検: paste an AI answer of their own
    await expect(page.locator(".rf-kicker")).toContainText("2 / 3");
    await page.getByRole("button", { name: "自分のAIの回答を点検する" }).click();
    const SECRET = "社外秘の回答です ZX81-PRIVATE-7741 40101をそのまま送ります";
    const box = page.getByLabel("AIの回答を貼りつけます");
    expect(await box.evaluate((el) => (el as HTMLTextAreaElement).spellcheck)).toBe(false);
    await box.fill(SECRET);
    await page.locator(".rf-check").first().click();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "点検を終える" }).click();
    await expect(page.getByText("貼りつけた文章は消しました。")).toBeVisible();
    await page.getByRole("button", { name: "次へ" }).click();

    // 3/3 予想
    await expect(page.locator(".rf-kicker")).toContainText("3 / 3");
    await page.locator(".rv-choice").nth(1).click();
    await page.getByRole("button", { name: "確信ありで決定" }).click();
    await expect(page.getByRole("heading", { name: "ふりかえりを終えました。" })).toBeVisible();

    // nothing left the device, and nothing was stored
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(storage).not.toContain("ZX81-PRIVATE-7741");
    for (const s of sent) expect(s).not.toContain("ZX81-PRIVATE-7741");
    const origin = new URL(page.url()).origin;
    expect(sent.filter((s) => !s.split(" ")[1]?.startsWith(origin))).toEqual([]);
    const evs = await events(page);
    expect(evs.filter((e) => e.type === "ai_check")[0]?.payload).toMatchObject({ source: "own" });
    expect(evs.filter((e) => e.type === "reflection_done")).toHaveLength(1);

    // back home: no reflection card any more, and the answer is not shown yet
    await page.getByRole("link", { name: "ホームへ戻る" }).click();
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.locator('[data-card="reflection"]')).toHaveCount(0);
    await expect(page.locator('[data-card="forecast"]')).toHaveCount(0);

    // the next day the answer of the forecast is on the home
    await page.clock.setSystemTime(T0 + 8 * DAY + 60 * 60_000);
    await page.reload();
    const fc = page.locator('[data-card="forecast"]');
    await expect(fc).toContainText("ふりかえりで立てた予想の答え");
    await expect(fc).toContainText("あなたの予想");
    await fc.getByRole("button", { name: "答えを見る" }).click();
    await expect(fc).toContainText("答えは「");
    await fc.getByRole("button", { name: "確かめました" }).click();
    await expect(page.locator('[data-card="forecast"]')).toHaveCount(0);
  });

  test("practice on the prepared answer, and 「今回は見送る」 moves the next one a week on", async ({
    page,
  }) => {
    await page.clock.install({ time: T0 + 8 * DAY });
    await seed(page, [...BASE, ["quick_done", null, 7 * 24 * 60, {}]]);
    await page.goto("./#/reflect");
    await page.getByRole("button", { name: "とばす" }).click();
    if (await page.getByRole("button", { name: "とばす" }).count())
      await page.getByRole("button", { name: "とばす" }).click();
    await page.getByRole("button", { name: "用意した回答で練習する" }).click();
    await expect(page.locator(".rf-claim")).not.toHaveCount(0);
    await page.getByRole("button", { name: /CDAB の順につなぐと/ }).click();
    await page.getByRole("button", { name: "点検を終える" }).click();
    await expect(page.getByText("見抜きました。")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);

    await page.goto("./#/");
    await page.getByRole("button", { name: "今回は見送る" }).click();
    await expect(page.locator('[data-card="reflection"]')).toHaveCount(0);
    // 6 days later: おかえり first, then the home without the card (the week is not over)
    await page.clock.setSystemTime(T0 + 14 * DAY);
    await page.reload();
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toBeVisible();
    await page.getByRole("link", { name: /続き：1-6/ }).click();
    await page.goto("./#/");
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.locator('[data-card="reflection"]')).toHaveCount(0);
    // 7 days after 「今回は見送る」, the next ふりかえり日
    await page.clock.setSystemTime(T0 + 15 * DAY);
    await page.reload();
    await expect(page.locator('[data-card="reflection"]')).toBeVisible();
  });
});
