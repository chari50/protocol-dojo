import { expect, type Page, test } from "@playwright/test";

/** 2-4 (three ways of reading side by side) and 5-3 (the offset at the end of a time). */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function predict(page: Page, option: string, answerHas: string) {
  await expect(kicker(page)).toContainText("1 / 4");
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "たぶんで決定" }).click();
  await expect(page.locator(".wo-reveal")).toContainText(answerHas);
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

async function check(page: Page, noun: string, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText(`誤っている${noun}はどれでしょう？`)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText(`その${noun}は合っています。`, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new").first()).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

async function term(page: Page, question: string, name: string, wrongWord: string, word: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
  expect(await noHorizontalScroll(page)).toBe(true);
}

/** The column each 2-4 card goes to, in the order the cards come. */
const COMPARE_ORDER = [
  "ポーリング",
  "Trap",
  "COV",
  "ポーリング",
  "ポーリング",
  "Trap",
  "COV",
  "COV",
  "ポーリング",
  "Trap",
  "COV",
  "Trap",
] as const;

/** Where each 5-3 card lands on the Japan-time graph, in order. */
const TZ_ORDER = ["08:20", "08:20", "17:20", "前の日の 23:20", "読む側しだい", "08:20"] as const;

test.describe("units 2-4 and 5-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 2-4 and 5-3", async ({ page }) => {
    await page.goto("./#/u/2-4");

    // ---- 2-4: a cut line while COV is subscribed; then the 3 × 3 table
    await expect(page.getByText("COV で受ける点。通信が10分切れたら、その間に気づける？")).toBeVisible();
    await expect(page.getByTestId("cm-scene")).toContainText("3000秒（50分）ごとに購読し直す");
    await predict(page, "気づける", "気づけません。");
    await expect(page.locator(".wo-echo")).toContainText("気づける");
    await expect(page.getByTestId("cm-count")).toContainText("0 / 12");
    // A wrong column keeps the card and asks again.
    await expect(page.getByTestId("cm-card")).toContainText("決まった間隔で問い合わせる");
    await page
      .getByRole("group", { name: "置く列" })
      .getByRole("button", { name: "Trap", exact: true })
      .click();
    await expect(page.getByTestId("cm-fb")).toContainText("もう一度選びましょう");
    await expect(page.getByTestId("cm-count")).toContainText("0 / 12");
    for (const [i, way] of COMPARE_ORDER.entries()) {
      await expect(next(page)).toBeDisabled();
      await page
        .getByRole("group", { name: "置く列" })
        .getByRole("button", { name: way, exact: true })
        .click();
      await expect(page.getByTestId("cm-fb")).toContainText("そうです。");
      await expect(page.getByTestId("cm-count")).toContainText(`${i + 1} / 12`);
    }
    await expect(page.locator('[data-cell="miss-cov"] span')).toHaveCount(2);
    await expect(page.locator('[data-cell="who-trap"]')).toContainText("受け口を開けて待つ");
    await expect(page.locator(".pr-done")).toContainText("900秒");
    await page.getByText("言い換えを開く").click();
    await expect(page.locator(".cm-alias")).toContainText("Webhook で届く形");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await expect(page.locator(".cm-rows")).toContainText("幅 0.5℃");
    await check(page, "設計", /50分ごとに購読し直します/, /1時間ごとに読みに行きます/, "10分より短い間隔");
    await term(
      page,
      "機器のほうから送ってくる形と、こちらから取りに行く形。この2つを、Web の言葉で何と呼ぶでしょう？",
      "これをプッシュとプル",
      "ヘッダーとボディ",
      "プッシュとプル",
    );
    // 「もう1つ」 opens 2-5.
    await page.getByRole("button", { name: "もう1つ" }).click();
    await expect(page).toHaveURL(/#\/u\/2-5$/);

    // ---- 5-3: 13:05 Japan time written with Z; then six written times onto the graph
    await page.goto("./#/u/5-3");
    await expect(
      page.getByText("日本時間 13:05 に読んだ値を、図の書き方で送った。グラフでは何時に並ぶ？"),
    ).toBeVisible();
    await expect(page.locator(".tz-ts")).toHaveText("2026-11-30T13:05:00Z");
    await predict(page, "13:05", "22:05 に並びます。");
    const graph = page.getByTestId("tz-graph").locator("svg");
    await expect(graph).toHaveAttribute("aria-label", /点線だけ/);
    await page.getByRole("button", { name: "17:20", exact: true }).click();
    await expect(page.getByTestId("tz-fb")).toContainText("もう一度選びましょう");
    for (const [i, where] of TZ_ORDER.entries()) {
      await expect(next(page)).toBeDisabled();
      await page.getByRole("button", { name: where, exact: true }).click();
      await expect(page.getByTestId("tz-fb")).toContainText("そうです。");
      await expect(page.getByTestId("tz-count")).toContainText(`${i + 1} / 6`);
      if (where === "17:20") await expect(graph).toHaveAttribute("aria-label", /点は 17:20/);
      if (where === "読む側しだい") await expect(graph).toHaveAttribute("aria-label", /08:20？・17:20？/);
    }
    await expect(page.getByTestId("tz-fb")).toContainText("時差 0 にそろえ");
    await expect(page.locator(".pr-done")).toContainText("このカードでは9時間");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await expect(page.locator(".cm-rows")).toContainText("13:05:00");
    await check(
      page,
      "設定",
      /末尾に \+09:00 を付けます/,
      /9時間足して 2026-11-30T22:05:00Z と書きます/,
      "9時間引いて",
    );
    await term(
      page,
      "Z や +00:00 が表す、時差 0 の世界の基準の時刻を、何と呼ぶでしょう？",
      "これを UTC（協定世界時）と呼びます。",
      "ローカル時刻",
      "UTC",
    );
    // 「もう1つ」 opens 5-4.
    await page.getByRole("button", { name: "もう1つ" }).click();
    await expect(page).toHaveURL(/#\/u\/5-4$/);
    await page.goto("./#/");

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T2-PUSHPULL-01",
      "T5-UTC-01",
    ]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([
      ["2-4", "2-5"],
      ["5-3", "5-4"],
    ]);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(2);
    await expect(page.locator(".map-units[aria-label^='テーマ2'] .u-no")).toHaveText([
      "2-1",
      "2-2",
      "2-3",
      "2-4",
      "2-5",
      "2-6",
      "2-7",
      "2-8",
      "2-9",
    ]);
  });

  test("a reload mid-unit keeps the placed cards", async ({ page }) => {
    await page.goto("./#/u/2-4");
    await predict(page, "わからない", "気づけません。");
    await page
      .getByRole("group", { name: "置く列" })
      .getByRole("button", { name: "ポーリング", exact: true })
      .click();
    await page
      .getByRole("group", { name: "置く列" })
      .getByRole("button", { name: "Trap", exact: true })
      .click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("cm-count")).toContainText("2 / 12");
    await expect(page.getByTestId("cm-card")).toContainText("期限付きで申し込み");
  });
});
