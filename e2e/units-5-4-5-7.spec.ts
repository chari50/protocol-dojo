import { expect, type Page, test } from "@playwright/test";

/** Units 5-4 (stale) and 5-7 (plausible), walked to the end. */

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

const inGroup = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

test.describe("units 5-4 and 5-7", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("5-4: the quality predicted, two cuts and the stuck check, then the filled-in good item", async ({
    page,
  }) => {
    await page.goto("./#/u/5-4");
    await expect(
      page.getByText("制御盤と室内機の間の通信線が切れた。その間に届く quality は？"),
    ).toBeVisible();
    await expect(page.getByTestId("st-predict")).toContainText("そのレジスタの値で答える");
    await predict(page, "comm_error", "good です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await inGroup(page, "切る所", "LAN を切る").click();
    await expect(page.getByTestId("st-table")).toContainText("comm_error");
    await expect(page.getByTestId("st-fb")).toContainText("6件とも value は null");
    await inGroup(page, "切る所", "通信線を切る").click();
    await expect(page.getByTestId("st-table")).not.toContainText("comm_error");
    await expect(page.getByTestId("st-fb")).toContainText("24.1℃ で答え続けます");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "同じ値の検査", "stuck_after_s 1200").click();
    await expect(page.getByTestId("st-table")).toContainText("uncertain");
    await expect(page.getByTestId("st-fb")).toContainText("10:25 から");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).toContainText("3つをためしました");
    await expect(page.locator(".pr-done")).not.toContainText("前回値保持");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("st-check")).toContainText("AHU-1");
    await check(page, "対応", /色の帯/, /最後に読めた値を入れ/, "value を null");
    await term(
      page,
      "通信が切れたあとも、新しい値の代わりに、最後に受けた値を出し続ける動きを、何と呼ぶでしょう？",
      "ゼロクリア",
      "前回値保持",
    );
    await expect(page.locator(".sf-product")).toContainText("send_comm_error_quality");
    await finish(page, "5-4", "T5-HOLDLAST-01", "5-5");
  });

  test("5-4: a reload keeps the switches", async ({ page }) => {
    await page.goto("./#/u/5-4");
    await predict(page, "わからない", "good です。");
    await inGroup(page, "切る所", "通信線を切る").click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.getByTestId("st-fb")).toContainText("24.1℃ で答え続けます");
  });

  test("5-7: the uncertain count predicted, two scenes × two ways, then dropping the record", async ({
    page,
  }) => {
    await page.goto("./#/u/5-7");
    await expect(page.getByText("AHU-1 の還気温度を5回読んだ。uncertain で届くのは何件？")).toBeVisible();
    await expect(page.getByTestId("pl-predict")).toContainText("max_step 2.0");
    await predict(page, "1件", "2件です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    await inGroup(page, "扱い", "捨てる").click();
    await expect(page.getByTestId("pl-arrived")).toHaveText("8");
    await expect(page.getByTestId("pl-fb")).toContainText("何があったかは分かりません");
    await inGroup(page, "扱い", "印を付けて送る").click();
    await expect(page.getByTestId("pl-arrived")).toHaveText("10");
    await expect(page.getByTestId("pl-marked")).toHaveText("2");
    await inGroup(page, "場面", "13:04 に弁が閉じる").click();
    await expect(page.getByTestId("pl-marked")).toHaveText("1");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "扱い", "捨てる").click();
    await expect(page.getByTestId("pl-arrived")).toHaveText("9");
    await expect(page.getByTestId("pl-fb")).toContainText("13:05 に見えます");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).not.toContainText("外れ値");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("pl-check")).toContainText("32767");
    await check(
      page,
      "対応",
      /警報を出す値ではなく/,
      /保存する前に、valid_max を超えた回を取り除きます/,
      "取り除かずに保存し",
    );
    await term(
      page,
      "ほかの値から大きく離れていて、測りまちがいや故障を疑う値を、何と呼ぶでしょう？",
      "欠測値",
      "外れ値",
    );
    await expect(page.locator(".sf-product")).toContainText("/metrics");
    await finish(page, "5-7", "T5-OUTLIER-01", "5-8");
  });
});
