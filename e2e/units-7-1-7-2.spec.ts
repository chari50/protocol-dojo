import { expect, type Page, test } from "@playwright/test";

/** Units 7-1 (tsdb) and 7-2 (series), walked to the end. */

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

async function check(page: Page, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText("誤っている設計はどれでしょう？")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText("その設計は合っています。", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new").first()).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

async function term(page: Page, question: string, wrongWord: string, word: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(`これを${word}と呼びます。`);
  await expect(page.locator(".sf-product")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

async function finish(page: Page, unit: string, termId: string, nextUnit: string) {
  await page.getByRole("button", { name: "今日はここまで" }).click();
  await expect(page).toHaveURL(/#\/$/);
  const log = await events(page);
  expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([termId]);
  const done = log.filter((e) => e.type === "unit_completed");
  expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([[unit, nextUnit]]);
}

const tap = async (page: Page, name: string, times = 1) => {
  for (let i = 0; i < times; i++) await page.getByRole("button", { name, exact: true }).click();
};

test.describe("units 7-1 and 7-2", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("7-1: the hour predicted, three ranges and two stores tried, then the received_ts mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/7-1");
    await expect(page.getByText("10分ごとに読んだ還気温度を1日ためた。13:00〜14:00は何件？")).toBeVisible();
    // The rule of the range is on the figure, and both-ends-in is an option (judge (2)-2).
    await expect(page.locator(".t7-day figcaption")).toContainText("14:00 ちょうどに読んだ値は入れない");
    await expect(page.getByRole("button", { name: "7件", exact: true })).toBeVisible();
    await predict(page, "1件", "6件です。");

    const n = page.getByTestId("t7-n");
    await expect(n).toHaveText("6件");
    await expect(page.getByTestId("t7-rows")).toContainText("09:00");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    // The start cannot pass the stop.
    await tap(page, "始めを1時間遅くする");
    await expect(page.getByTestId("t7-start")).toHaveText("09:00");
    await tap(page, "終わりを1時間遅くする", 4);
    await tap(page, "始めを1時間遅くする", 4);
    await expect(n).toHaveText("6件");
    await expect(page.getByTestId("t7-rows")).toContainText("13:50");
    await expect(page.getByTestId("t7-rows")).not.toContainText("14:00");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await page.getByRole("button", { name: "最新値の表", exact: true }).click();
    await expect(n).toHaveText("0件");
    await expect(page.getByTestId("t7-rows")).toContainText("この範囲に入る値はありません");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "クラウドの DB", exact: true }).click();
    await tap(page, "始めを1時間早くする", 13);
    await tap(page, "終わりを1時間遅くする", 10);
    await expect(n).toHaveText("144件");
    await expect(page.getByTestId("t7-rows")).toContainText("ほか 140件");
    await expect(page.locator(".pr-done")).toContainText("3つをためしました");
    await expect(page.locator(".pr-done")).not.toContainText("時系列DB");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await check(
      page,
      /値が前の回と同じでも/,
      /その received_ts で範囲を決めて/,
      "読んだ時刻（gateway_ts）の列",
    );
    await term(
      page,
      "読んだ回ごとに時刻と値を組にしてため、時刻の範囲を決めて取り出すデータベースを、何と呼ぶでしょう？",
      "キー・バリューストア",
      "時系列DB",
    );
    await finish(page, "7-1", "T7-TSDB-01", "7-2");
  });

  test("7-1: a reload keeps the range and the store", async ({ page }) => {
    await page.goto("./#/u/7-1");
    await predict(page, "わからない", "6件です。");
    await tap(page, "終わりを1時間遅くする", 2);
    await page.getByRole("button", { name: "最新値の表", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("t7-stop")).toHaveText("12:00");
    await expect(page.getByRole("button", { name: "最新値の表", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("7-2: the series predicted, seven items sorted, then the renamed-tag mistake", async ({ page }) => {
    await page.goto("./#/u/7-2");
    await expect(
      page.getByText("AHU-1 の2点を10分ごとに1日送った。系列（グラフの線）は何本？"),
    ).toBeVisible();
    await predict(page, "288本", "2本です。");

    const card = page.getByTestId("se-card");
    const fb = page.getByTestId("se-fb");
    await expect(page.getByTestId("task-count")).toContainText("0 / 7");
    await expect(card).toContainText('"tag_name"');
    await page.getByRole("button", { name: "読んだ回ごとに記録する列", exact: true }).click();
    await expect(fb).toContainText("同じ点の行どうし");
    await expect(card).toContainText('"tag_name"');
    await expect(page.getByTestId("se-recs")).toContainText("13:00・13:10・13:20 に読んだ6件");
    for (const [key, pick, has] of [
      ["tag_name", "系列を分ける列", "2本の系列"],
      ["value", "読んだ回ごとに記録する列", "6本の系列"],
      ["site_id", "系列を分ける列", "ほかの現場から届く件"],
      ["measurement_id", "読んだ回ごとに記録する列", "送り直し"],
      ["unit", "系列を分ける列", "別の系列になります"],
      ["quality", "読んだ回ごとに記録する列", "3本の系列"],
      ["gateway_id", "系列を分ける列", "gateway.yaml"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(card).toContainText(`"${key}"`);
      await page.getByRole("button", { name: pick, exact: true }).click();
      await expect(fb).toContainText(has);
    }
    await expect(page.getByTestId("task-count")).toContainText("7 / 7");
    await expect(page.getByTestId("se-done")).not.toContainText("タグ");
    await expect(page.getByTestId("se-cols")).toContainText("measurement_id");
    await expect(page.getByTestId("se-recs")).toContainText("comm_error");
    await expect(page.getByTestId("se-failed")).toContainText("quality だけを残します");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("se-check")).toContainText("comm_error");
    await check(page, /gateway_id が違うので別の系列/, /末尾に「（切断）」を付けて/, "読んだ回で変えず");
    await term(
      page,
      "InfluxDB では、どの系列かを分ける列と、読んだ回ごとに記録する列。この2つを、何と呼ぶでしょう？",
      "ヘッダーとボディ",
      "タグとフィールド",
    );
    await expect(page.locator(".sf-product")).toContainText("ラベルと呼び、値は1つだけです");
    await finish(page, "7-2", "T7-SERIES-01", "7-3");
  });
});
