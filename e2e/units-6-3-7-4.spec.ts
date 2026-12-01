import { expect, type Page, test } from "@playwright/test";

/** Units 6-3 (retry) and 7-4 (retain), walked to the end. */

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
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText(`その${noun}は合っています。`, { exact: false })).toBeVisible();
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

/** A run button of 6-3, found inside its reply's group (L-124). */
const run = (page: Page, group: string, how: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name: new RegExp(`^${how}`) });

test.describe("units 6-3 and 7-4", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("6-3: the sends predicted, two replies × three ways run, then the 422 mistake", async ({ page }) => {
    await page.goto("./#/u/6-3");
    await expect(page.getByText("API が1時間30分、503 を返し続けた。そのあいだに、何回送る？")).toBeVisible();
    await expect(page.getByTestId("rt-predict")).toContainText("最初の1回も数える");
    await expect(page.getByRole("button", { name: "8回", exact: true })).toBeVisible();
    await predict(page, "180回", "10回です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 6");
    await run(page, "429（混んでいる）", "10秒ごとに送る").click();
    await expect(page.getByTestId("rt-busy-fixed")).toHaveText("61回・10:00 に届いた");
    await expect(page.getByTestId("rt-fb")).toContainText("10秒ごとに要求を重ねています");
    await run(page, "429（混んでいる）", "間を倍に広げる").click();
    await expect(page.getByTestId("rt-busy-backoff")).toHaveText("6回・15:30 に届いた");
    await expect(page.getByTestId("rt-fb")).toContainText("61回から 6回に減りました");
    await run(page, "429（混んでいる）", "別の置き場へ").click();
    await expect(page.getByTestId("rt-fb")).toContainText("人が戻すまで届きません");
    await expect(next(page)).toBeDisabled();
    const reject = "400（JSON の形を受け付けない）";
    await run(page, reject, "10秒ごとに送る").click();
    await expect(page.getByTestId("rt-reject-fixed")).toHaveText("180回・outbox に残る");
    await run(page, reject, "間を倍に広げる").click();
    await run(page, reject, "別の置き場へ").click();
    await expect(page.getByTestId("rt-reject-aside")).toHaveText("1回・別の置き場");
    await expect(page.getByTestId("task-count")).toContainText("6 / 6");
    await expect(page.locator(".pr-done")).toContainText("6つをためしました");
    await expect(page.locator(".pr-done")).not.toContainText("バックオフ");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("rt-check")).toContainText("422");
    await check(page, "設定", /Retry-After: 60 が付いていたら/, /422 が返った件も/, "送り直さず");
    await term(
      page,
      "失敗するたびに、次に送り直すまでの待ち時間を長くしていくやり方を、何と呼ぶでしょう？",
      "Retry-After",
      "バックオフ",
    );
    await expect(page.locator(".sf-product")).toContainText("requeue-quarantine");
    await finish(page, "6-3", "T6-BACKOFF-01", "6-4");
  });

  test("6-3: a reload keeps the runs", async ({ page }) => {
    await page.goto("./#/u/6-3");
    await predict(page, "わからない", "10回です。");
    await run(page, "429（混んでいる）", "間を倍に広げる").click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("rt-busy-backoff")).toHaveText("6回・15:30 に届いた");
    await expect(page.getByTestId("task-count")).toContainText("1 / 6");
  });

  test("7-4: the highest value predicted, three ages looked at, then the mean-only mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/7-4");
    await expect(
      page.getByText("半年後にグラフを見ると、13時台でいちばん高く描かれるのは何℃？"),
    ).toBeVisible();
    await expect(page.getByTestId("rn-predict")).toContainText("生の値は30日");
    await predict(page, "29.5℃", "25.4℃です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await page.getByRole("button", { name: "翌日に見る", exact: true }).click();
    await expect(page.getByTestId("rn-top")).toContainText("27.9℃");
    await expect(page.getByTestId("rn-count")).toHaveText("144");
    await page.getByRole("button", { name: "40日後に見る", exact: true }).click();
    await expect(page.getByTestId("rn-drawn")).toHaveText("1時間ごとの平均");
    await expect(page.getByTestId("rn-top")).toContainText("25.2℃");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "400日後に見る", exact: true }).click();
    await expect(page.getByTestId("rn-count")).toHaveText("1");
    await expect(page.getByTestId("rn-fb")).toContainText("平らな線");
    await expect(page.locator(".pr-done")).toContainText("3つの時点を見ました");
    await expect(page.locator(".pr-done")).not.toContainText("ダウンサンプリング");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("rn-check")).toContainText("20℃");
    await check(page, "設計", /8760件/, /平均を残し、最大は捨てます/, "平均と最大");
    await term(
      page,
      "細かく記録した値を、1時間ごとの平均などにまとめ、値の数を減らして残すことを、何と呼ぶでしょう？",
      "保持期間",
      "ダウンサンプリング",
    );
    await expect(page.locator(".sf-product")).toContainText("shard group");
    await finish(page, "7-4", "T7-DOWNSAMPLE-01", "7-5");
  });
});
