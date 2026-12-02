import { expect, type Page, test } from "@playwright/test";

/** Units 2-7 (inform) and 2-8 (resub), walked to the end. */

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
  await expect(page.locator(".tp-name")).toContainText(`これを ${word} と呼びます。`);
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

test.describe("units 2-7 and 2-8", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("2-7: sends to a stopped receiver predicted, losses compared, then a notice 1 minute before the receiver is back", async ({
    page,
  }) => {
    await page.goto("./#/u/2-7");
    await expect(
      page.getByText("受け手は40秒まで止まる。返事のある通知を、UPS-1 は何回送る？"),
    ).toBeVisible();
    await expect(page.getByTestId("nt-predict")).toContainText(
      "送り直しは5回まで（最初の1回と合わせて6回まで）",
    );
    await predict(page, "5回", "4回です。");

    const fb = page.getByTestId("nt-fb");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(fb).toContainText("選びましょう");
    await pick(page, "通知の形", "Trap");
    await pick(page, "途中で消えるもの", "通知が1つ消える");
    await expect(page.getByTestId("nt-run")).toContainText("途中で消えた");
    await expect(fb).toContainText("UPS-1 は1回送っただけです");
    await pick(page, "通知の形", "返事のある通知");
    await expect(fb).toContainText("2回目で受け手に届きました");
    await expect(next(page)).toBeDisabled();
    await pick(page, "途中で消えるもの", "返事が1つ消える");
    await expect(fb).toContainText("同じ通知が2回届きました");
    await expect(fb).toContainText("受け手は番号で見分けられます。");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("Inform");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("nt-check")).toContainText("30分止める");
    await check(page, "説明", /どちらも UPS-1 の側の設定です/, /戻る1分前に出た通知は/, "15秒ずつ4回");
    await term(page, "Report", "Inform", "Trap も返事のある通知も受けません");
    await finish(page, "2-7", "T2-INFORM-01", "2-8");
  });

  test("2-8: a change after a restart predicted, the timeline compared, then renewing every 40 minutes", async ({
    page,
  }) => {
    await page.goto("./#/u/2-8");
    await expect(page.getByText("制御盤の再起動のあと、9:35 の変化は通知で届く？")).toBeVisible();
    await expect(page.getByTestId("rs-predict")).toContainText("購読の記録を持ち越さない");
    await predict(page, "届く", "届きません。");

    const fb = page.getByTestId("rs-fb");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(fb).toContainText("どれも通知で届きました");
    await pick(page, "制御盤の再起動", "9:28 に再起動");
    await expect(page.getByTestId("rs-legend")).toContainText("届かなかった変化");
    await expect(fb).toContainText("22分、購読が消えていました");
    await expect(fb).toContainText("最後に届いた通知は 9:25 の変化です");
    await expect(fb).toContainText("9:35・9:45");
    await pick(page, "購読し直す間隔", "20分ごと");
    await expect(fb).toContainText("12分、購読が消えていました");
    await expect(next(page)).toBeDisabled();
    await pick(page, "制御盤の再起動", "再起動なし");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("Lifetime");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("rs-check")).toContainText("30分以内に戻す");
    await check(
      page,
      "手順",
      /次に購読し直した時点で通知が戻ります/,
      /40分ごとにします/,
      "期限の 1800秒より短い間隔",
    );
    await term(page, "Update_Interval", "Lifetime", "COV の購読をしません");
    await finish(page, "2-8", "T2-LIFETIME-01", "3-1");
  });

  test("2-8: a reload keeps the choices", async ({ page }) => {
    await page.goto("./#/u/2-8");
    await predict(page, "わからない", "届きません。");
    await pick(page, "制御盤の再起動", "9:28 に再起動");
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("rs-fb")).toContainText("22分、購読が消えていました");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
  });
});
