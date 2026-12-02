import { expect, type Page, test } from "@playwright/test";

/** Units 7-5 (aggkind) and 7-6 (serieskeys), walked to the end. */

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

async function term(page: Page, wrongWord: string, word: string, productHas: string) {
  await expect(page.locator(".wo-name")).toContainText("何と呼ぶでしょう？");
  await expect(page.locator(".wo-name")).not.toContainText(word);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(`これを${word}と呼びます。`);
  await expect(page.locator(".sf-product")).toContainText(productHas);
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

const pick = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true }).click();

test.describe("units 7-5 and 7-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("7-5: a meter's mean predicted, three points summed up three ways, then averaging hourly amounts", async ({
    page,
  }) => {
    await page.goto("./#/u/7-5");
    await expect(page.getByText("集計表はどの点も平均。PM-9 の kWh の欄は何 kWh？")).toBeVisible();
    await expect(page.getByTestId("ag-predict")).toContainText("読んだ値の合計 ÷ 読んだ回数");
    await predict(page, "117 kWh", "2400 kWh です。");

    const table = page.getByTestId("ag-table");
    const fb = page.getByTestId("ag-fb");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    for (const point of ["還気温度", "有効電力", "電力量"]) {
      await pick(page, "見る点", point);
      for (const way of ["平均", "最大", "最後 − 最初"]) await pick(page, "まとめ方", way);
    }
    await expect(table).toContainText("24.7 ℃");
    await expect(table).toContainText("52 kW");
    await expect(table).toContainText("5337.6 kWh");
    await expect(table).toContainText("+254 kWh");
    await expect(fb).toContainText("この6時間に使った電力量です");
    await pick(page, "まとめ方", "平均");
    await expect(fb).toContainText("使った量ではありません");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("集約");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("ag-check")).toContainText("前の回との差");
    await check(page, "説明", /いちばん使った1時間の量は/, /24個の差（0時台〜23時台）を平均した値/, "足して");
    await term(page, "スカラー関数", "集約関数", "平均・最大・差は出しません");
    await finish(page, "7-5", "T7-AGGFN-01", "7-6");
  });

  test("7-6: series of quality predicted, columns added, then a rounded timestamp as a key", async ({
    page,
  }) => {
    await page.goto("./#/u/7-6");
    await expect(page.getByText("図の点を1か月送った。系列（グラフの線）は最大何本？")).toBeVisible();
    await expect(page.getByTestId("sk-predict")).toContainText("site_id・tag_name・quality");
    await predict(page, "50本", "200本です。");

    const table = page.getByTestId("sk-table");
    const fb = page.getByTestId("sk-fb");
    await expect(table).toContainText("12本");
    await pick(page, "系列を分ける列に足す", "unit");
    await expect(fb).toContainText("系列は分かれません");
    await pick(page, "系列を分ける列に足す", "quality");
    await expect(table).toContainText("48本");
    await expect(fb).toContainText("それより増えません");
    await expect(next(page)).toBeDisabled();
    await pick(page, "系列を分ける列に足す", "measurement_id");
    await expect(table).toContainText("630,720本");
    await expect(fb).toContainText("増え続けます");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("カーディナリティ");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("sk-check")).toContainText("300点");
    await check(page, "設計", /unit は点ごとに1つだけ決まっていて/, /日付に丸めて/, "時刻の列");
    await term(page, "スループット", "カーディナリティ", "gateway_points_failing");
    await finish(page, "7-6", "T7-CARD-01", "8-1");
  });

  test("7-6: a reload keeps the columns", async ({ page }) => {
    await page.goto("./#/u/7-6");
    await predict(page, "わからない", "200本です。");
    await pick(page, "系列を分ける列に足す", "quality");
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("sk-table")).toContainText("48本");
  });
});
