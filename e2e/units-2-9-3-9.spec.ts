import { expect, type Page, test } from "@playwright/test";

/** Units 2-9 (opcsub) and 3-9 (bipnet), walked to the end. */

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

async function term(page: Page, questionHas: string, wrongWord: string, word: string, productHas: string) {
  await expect(page.locator(".wo-name")).toContainText(questionHas);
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

const tap = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

test.describe("units 2-9 and 3-9", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("2-9: the values in one notification predicted, the knobs turned, then the publishing mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/2-9");
    await expect(page.getByTestId("os-predict")).toContainText("通知の 125ms あとから 250ms ごとに値を見る");
    await predict(page, "5個", "4個です。");

    const count = page.getByTestId("task-count");
    const sum = page.getByTestId("os-sum");
    await expect(count).toContainText("0 / 3");
    await expect(sum).toContainText("通知に入った値 4個");
    await tap(page, "キューの大きさを小さくする");
    await expect(page.getByTestId("os-queue")).toHaveText("5個");
    await expect(count).toContainText("0 / 3");
    await tap(page, "キューの大きさを小さくする");
    await expect(sum).toContainText("捨てた値 2個");
    await expect(sum).toContainText("印 あり");
    await expect(count).toContainText("1 / 3");
    await tap(page, "キューの大きさを小さくする");
    await expect(sum).toContainText("通知に入った値 1個");
    await expect(sum).toContainText("印 なし");
    await expect(count).toContainText("2 / 3");
    await expect(next(page)).toBeDisabled();
    await tap(page, "頼むサンプリング間隔を小さくする");
    await tap(page, "頼むサンプリング間隔を小さくする");
    await expect(page.getByTestId("os-sampling")).toHaveText("100ms");
    await expect(page.getByTestId("os-used")).toHaveText("200ms");
    await expect(count).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).toContainText("3つをためしました");
    await expect(page.locator(".wo-step")).not.toContainText("Subscription");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("os-check")).toContainText("QueueSize 1");
    await check(
      page,
      "説明",
      /たとえば 15 を頼み/,
      /Publishing Interval を 100ms にすれば/,
      "Sampling Interval を 100ms",
    );
    await term(page, "まとめて送らせる単位", "Publisher", "Subscription", "Subscription を作りません");
    await finish(page, "2-9", "T2-OPCSUB-01", "3-1");
  });

  test("3-9: the devices reached predicted, the relays placed, then the targeted Who-Is mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/3-9");
    await expect(page.getByTestId("bn-predict")).toContainText("放送は通さない");
    await predict(page, "7台", "10台です。");

    const count = page.getByTestId("task-count");
    const fb = page.getByTestId("bn-fb");
    const relay = (id: string) =>
      page
        .getByRole("group", { name: "中継の機器を置く" })
        .getByRole("button", { name: id, exact: true })
        .click();
    const whois = () => tap(page, "Who-Is を送る（範囲なし）");
    await expect(count).toContainText("0 / 4");
    await whois();
    await expect(fb).toContainText("7台に着きました");
    await expect(page.getByTestId("bn-B")).toContainText("着かない");
    await relay("A");
    await expect(fb).toContainText("もう一度送って");
    await whois();
    await expect(fb).toContainText("7台に着きました");
    await relay("B");
    await whois();
    await expect(fb).toContainText("10台に着きました");
    await expect(page.getByTestId("bn-C")).toContainText("着かない");
    await expect(count).toContainText("3 / 4");
    await expect(next(page)).toBeDisabled();
    // The direct read is asked for with no relay at all.
    await tap(page, "AHU-61 を直接読む");
    await expect(count).toContainText("3 / 4");
    await relay("A");
    await relay("B");
    await tap(page, "AHU-61 を直接読む");
    await expect(fb).toContainText("AHU-61に着きました");
    await expect(count).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).toContainText("4つをためしました");
    await expect(page.locator(".wo-step")).not.toContainText("BBMD");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("bn-check")).toContainText("198.51.100.0/24 にだけある");
    await check(
      page,
      "説明",
      /203.0.113.0\/24 にも 192.0.2.0\/24 にも中継の機器がないので/,
      /198.51.100.0\/24 に中継の機器があるので/,
      "device_addresses に 6101 と 198.51.100.61 を書き",
    );
    await term(page, "放送をほかのサブネットへ運ぶ機器", "IP ヘルパー", "BBMD", "BBMD の設定も");
    await finish(page, "3-9", "T3-BBMD-01", "4-1");
  });

  test("3-9: a reload keeps the relays and the last send", async ({ page }) => {
    await page.goto("./#/u/3-9");
    await predict(page, "わからない", "10台です。");
    await page.getByRole("group", { name: "中継の機器を置く" }).getByRole("button", { name: "A" }).click();
    await tap(page, "Who-Is を送る（範囲なし）");
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("bn-fb")).toContainText("7台に着きました");
    await expect(
      page.getByRole("group", { name: "中継の機器を置く" }).getByRole("button", { name: "A" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("task-count")).toContainText("1 / 4");
  });
});
