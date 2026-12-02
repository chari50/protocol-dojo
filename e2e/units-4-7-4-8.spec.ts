import { expect, type Page, test } from "@playwright/test";

/** Units 4-7 (engunits) and 4-8 (counter), walked to the end. */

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

test.describe("units 4-7 and 4-8", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("4-7: the ℃ graph predicted, units swapped, then the kW summed as kWh", async ({ page }) => {
    await page.goto("./#/u/4-7");
    await expect(page.getByText("unit を degF と書いた室温 23。グラフでは何℃？")).toBeVisible();
    await expect(page.getByTestId("eu-predict")).toContainText("(値 − 32) × 5 ÷ 9");
    await predict(page, "23℃", "−5℃ です。");

    const result = page.getByTestId("eu-result");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(result).toContainText("21.5〜26.0℃");
    await pick(page, "points.csv の unit", "degF");
    await expect(result).toContainText("−5.8〜−3.3℃");
    await pick(page, "見る点", "有効電力");
    await expect(result).toContainText("45 kWh");
    await pick(page, "points.csv の unit", "kWh");
    await expect(result).toContainText("2700 kWh");
    await expect(page.getByTestId("task-count")).toContainText("2 / 3");
    await expect(next(page)).toBeDisabled();
    await pick(page, "points.csv の unit", "kW");
    await pick(page, "見る点", "還気温度");
    await pick(page, "points.csv の unit", "degC");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("工学");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("eu-check")).toContainText("1440回");
    await check(page, "説明", /平均に 24 を掛けて/, /1分ごとに読んだ kW の値を1日分足して/, "60 で割って");
    await term(page, "SI 単位", "工学単位", "unit 列の文字を");
    await finish(page, "4-7", "T4-ENGUNITS-01", "4-8");
  });

  test("4-8: the meter's wrap predicted, a wrap and a restart compared, then adding on every minus", async ({
    page,
  }) => {
    await page.goto("./#/u/4-8");
    await expect(page.getByText("PM-9 が 999990 → 15 kWh。この1時間の使用量は？")).toBeVisible();
    await expect(page.getByTestId("ct-predict")).toContainText("999999 の次は 0 に戻る");
    await predict(page, "24 kWh", "25 kWh です。");

    const table = page.getByTestId("ct-table");
    const hour = () => page.getByRole("button", { name: "1時間進める", exact: true }).click();
    for (let i = 0; i < 3; i++) await hour();
    await expect(table).toContainText("−999,974");
    await expect(page.getByTestId("ct-fb")).toContainText("26 kWh");
    await pick(page, "見る値", "UPS-1 の受けたバイト数");
    const reboot = page.getByRole("button", { name: "再起動をはさんで1時間進める", exact: true });
    await expect(reboot).toBeDisabled();
    await hour();
    await hour();
    await expect(table).toContainText("−4,294,727,296");
    await expect(page.getByTestId("ct-fb")).toContainText("止まっていません");
    await expect(next(page)).toBeDisabled();
    await reboot.click();
    await expect(table).toContainText("60,000");
    await expect(page.getByTestId("ct-fb")).toContainText("戻りました");
    await expect(reboot).toBeDisabled();
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("積算");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("ct-check")).toContainText("5分ごと");
    await check(
      page,
      "対応",
      /差がプラスでも/,
      /一周したとして 4294967296 を足し/,
      "sysUpTime が前の回より進んでいるときに",
    );
    await term(page, "瞬時値", "積算値", "前の回との差は出しません");
    await finish(page, "4-8", "T4-ACCUM-01", "5-1");
  });

  test("4-8: a reload keeps the rows", async ({ page }) => {
    await page.goto("./#/u/4-8");
    await predict(page, "わからない", "25 kWh です。");
    await page.getByRole("button", { name: "1時間進める", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("ct-table")).toContainText("999,956");
  });
  test("4-8: the restart still works after many hours, also after a reload", async ({ page }) => {
    await page.goto("./#/u/4-8");
    await predict(page, "わからない", "25 kWh です。");
    const hour = page.getByRole("button", { name: "1時間進める", exact: true });
    for (let i = 0; i < 3; i++) await hour.click();
    await pick(page, "見る値", "UPS-1 の受けたバイト数");
    for (let i = 0; i < 26; i++) await hour.click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    const reboot = page.getByRole("button", { name: "再起動をはさんで1時間進める", exact: true });
    await expect(reboot).toBeEnabled();
    await reboot.click();
    await expect(page.getByTestId("ct-fb")).toContainText("戻りました");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(next(page)).toBeEnabled();
  });
});
