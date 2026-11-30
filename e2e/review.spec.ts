import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { UNITS } from "./a11y/screens";

/** The term of the first unit of the course: what 30秒だけ shows right after U0. */
const FIRST_TERM = UNITS.find((u) => u.required)?.term_id ?? "";

type Ev = { type: string; unit_id: string | null; item_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const FORBIDDEN = /連続|日ぶり|日空い|期限切れ|ストリーク|\d+\s*件/;

/**
 * Seed the log before the app starts: `[type, unit_id, days ago, payload?]`.
 * Times are counted back from now, so 「due」 works on any day the test runs.
 */
async function seed(page: Page, rows: [string, string | null, number, Record<string, unknown>?][]) {
  await page.addInitScript((rows) => {
    if (localStorage.getItem("pd.log.v1")) return;
    const now = Date.now();
    const evs = rows.map(([type, unit_id, daysAgo, payload], i) => ({
      schema_v: 1,
      event_id: `seed-${i}`,
      device_id: "seed",
      seq: i + 1,
      unit_id,
      item_id: null,
      variant_id: null,
      content_ver: 3,
      type,
      payload: payload ?? {},
      device_ts: new Date(now - daysAgo * 86_400_000 - (rows.length - i) * 1000).toISOString(),
      // The browser's own zone: the app counts days in each event's tz, and a fixed
      // Asia/Tokyo made "1 day ago" the same day as now between 15:00 and 24:00 UTC.
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }));
    localStorage.setItem("pd.log.v1", JSON.stringify(evs));
  }, rows);
}

/** 4-4 finished `daysAgo` days ago (so its first review is due today when daysAgo >= 1). */
const learned11 = (daysAgo: number): [string, string | null, number, Record<string, unknown>?][] => [
  ["unit_started", "4-4", daysAgo],
  ["check_answer", "4-4", daysAgo, { correct: true, fixed: true }],
  ["term_added", "4-4", daysAgo, { term_id: "T4-WORDORDER-01", mode: "chip" }],
  ["unit_completed", "4-4", daysAgo],
  ["trigger_skipped", null, daysAgo],
];

/** Index of the right (or a wrong) choice of the shown review question. */
async function choiceIndex(page: Page, right: boolean): Promise<number> {
  const texts = await page.locator(".rv-choice").allTextContents();
  const factsEl = page.locator(".rv-facts");
  const facts = (await factsEl.count()) ? ((await factsEl.textContent()) ?? "") : "";
  const m = /携帯温度計：([\d.]+)℃/.exec(facts);
  const isRight = (t: string) => {
    if (m) {
      // 1-1-q1: the order whose value is close to the hand-held thermometer.
      const v = /→ ([-\d.e+]+)℃/.exec(t);
      return v ? Math.abs(Number(v[1]) - Number(m[1])) <= 1 : false;
    }
    // The 確認 question: 4-4's answer is the whole answer, not a statement.
    return t.includes("この情報では決められない");
  };
  const i = texts.findIndex((t) => isRight(t) === right);
  expect(i).toBeGreaterThanOrEqual(0);
  return i;
}

test.describe("30秒だけ", () => {
  // The seeded events are in Asia/Tokyo; a browser in UTC would count days differently from 00:00 to 09:00 JST.
  test.use({ viewport: { width: 320, height: 640 }, timezoneId: "Asia/Tokyo" });

  test("right after U0: one term, then it is recorded as 今日も触った", async ({ page }) => {
    await seed(page, [
      ["unit_started", "u0", 0],
      ["unit_completed", "u0", 0],
    ]);
    await page.goto("./");
    await page.getByRole("link", { name: "30秒だけ" }).click();
    await expect(page.getByRole("heading", { name: "この用語を説明できますか？" })).toBeVisible();
    await expect(page.getByText("次の単元で出会う用語です。")).toBeVisible();
    await page.getByRole("button", { name: "答えを見る" }).click();
    await expect(page.locator(".rv-def")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "終わる" }).click();
    await expect(page.getByRole("heading", { name: "今日も触りました。" })).toBeVisible();
    const quick = (await events(page)).filter((e) => e.type === "quick_done");
    expect(quick).toHaveLength(1);
    expect(quick[0]?.payload).toMatchObject({ review: false, term_id: FIRST_TERM });
    await page.getByRole("link", { name: "ホームへ戻る" }).click();
    await expect(page.locator(".home")).toBeVisible();
  });

  test("with a learned unit: one review question and one term", async ({ page }) => {
    await seed(page, learned11(1));
    await page.goto("./#/quick");
    await expect(page.getByRole("heading", { name: "復習を1問" })).toBeVisible();
    await expect(page.locator(".mastery")).toContainText("触った");
    expect(await noHorizontalScroll(page)).toBe(true);
    // @axe-core/playwright is typed against a slightly older Page; the runtime API is the same.
    const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"];
    const results = await new AxeBuilder({ page: axePage }).include(".rv").analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    // Decide is disabled until a choice is picked.
    await expect(page.getByRole("button", { name: "確信ありで決定" })).toBeDisabled();
    await page
      .locator(".rv-choice")
      .nth(await choiceIndex(page, true))
      .click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.getByText("正解です。")).toBeVisible();
    await expect(page.locator(".mastery")).toContainText("1日後に自力で正解");
    await page.getByRole("button", { name: "用語を1つ" }).click();
    await expect(page.locator(".rv-flash")).toContainText("ワード順");
    await page.getByRole("button", { name: "終わる" }).click();
    await expect(page.getByText("今日も触りました。")).toBeVisible();
    const evs = await events(page);
    expect(evs.filter((e) => e.type === "review_answer")).toHaveLength(1);
    expect(evs.filter((e) => e.type === "review_answer")[0]?.payload).toMatchObject({
      correct: true,
      mode: "quick",
      due: true,
    });
    expect(evs.filter((e) => e.type === "quick_done")[0]?.payload).toMatchObject({ review: true });
    expect(await page.evaluate(() => document.body.textContent)).not.toMatch(FORBIDDEN);
  });
});

test.describe("おまけ after a unit", () => {
  // The seeded events are in Asia/Tokyo; a browser in UTC would count days differently from 00:00 to 09:00 JST.
  test.use({ viewport: { width: 320, height: 640 }, timezoneId: "Asia/Tokyo" });

  // 4-4 was learned 3 days ago (due), and a unit was just finished today.
  const rows = () => [
    ...learned11(3),
    ["unit_started", "sample", 0] as [string, string, number],
    ["unit_completed", "sample", 0] as [string, string, number],
  ];

  test("comes before the home and can be skipped", async ({ page }) => {
    await seed(page, rows());
    await page.goto("./");
    await expect(page.getByText("おまけ1問（20秒）")).toBeVisible();
    expect(await page.evaluate(() => document.body.textContent)).not.toMatch(FORBIDDEN);
    await page.getByRole("button", { name: "スキップ" }).click();
    await expect(page.locator(".home")).toBeVisible();
    expect((await events(page)).some((e) => e.type === "review_skipped")).toBe(true);
    await page.reload();
    await expect(page.locator(".home")).toBeVisible();
    await expect(page.getByText("おまけ1問（20秒）")).toHaveCount(0);
  });

  test("a sure wrong answer comes back tomorrow; then home", async ({ page }) => {
    await seed(page, rows());
    await page.goto("./");
    await expect(page.getByText("おまけ1問（20秒）")).toBeVisible();
    await page
      .locator(".rv-choice")
      .nth(await choiceIndex(page, false))
      .click();
    await page.getByRole("button", { name: "確信ありで決定" }).click();
    await expect(
      page.getByText("自信があった問いほど、直りやすいです。明日もう一度出します。"),
    ).toBeVisible();
    await page.getByRole("button", { name: "ホームへ" }).click();
    await expect(page.locator(".home")).toBeVisible();
    const ans = (await events(page)).filter((e) => e.type === "review_answer");
    expect(ans).toHaveLength(1);
    expect(ans[0]?.payload).toMatchObject({ correct: false, sure: true, mode: "extra" });
  });
});
