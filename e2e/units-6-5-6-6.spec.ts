import { expect, type Page, test } from "@playwright/test";

/** Units 6-5 (schema) and 6-6 (mqtt), walked to the end. */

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

async function term(page: Page, question: string, wrongWord: string, word: string, productHas: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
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

const inGroup = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

test.describe("units 6-5 and 6-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("6-5: the receiver predicted, three changes tried, then the rename kept at 1.1", async ({ page }) => {
    await page.goto("./#/u/6-5");
    await expect(page.getByText("ゲートウェイを更新した。受け手のグラフの値はどうなる？")).toBeVisible();
    await expect(page.getByTestId("sv-predict")).toContainText("左の数が 1 でない1件は");
    await predict(page, "グラフに出ず、保留の箱に入る", "「今までどおりの値が出る」です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(page.getByTestId("sv-fb")).toContainText("今までどおり描きました");
    await inGroup(page, "版", "1.1 にする").click();
    await expect(page.getByTestId("sv-item")).toContainText('"schema_version": "1.1"');
    await inGroup(page, "変えること", "value を 10倍した整数にする").click();
    await expect(page.getByTestId("sv-fb")).toContainText("235 ℃");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "版", "2.0 にする").click();
    await expect(page.getByTestId("sv-fb")).toContainText("保留の箱へ移しました");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("破壊");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("sv-check")).toContainText('"tag": "AHU-1.RA-T"');
    await check(
      page,
      "設計",
      /名前を変えた形は、schema_version を 2.0/,
      /中身は変わらず名前が変わるので/,
      "schema_version を 2.0 にし",
    );
    await term(
      page,
      "前の形に合わせて作った受け手が、手を入れないと正しく読めなくなる、送る形の変え方を、何と呼ぶでしょう？",
      "非推奨",
      "破壊的変更",
      "ADR 0012",
    );
    await finish(page, "6-5", "T6-BREAKING-01", "6-6");
  });

  test("6-6: sends counted, HTTPS and MQTT compared, then the unsubscribed app", async ({ page }) => {
    await page.goto("./#/u/6-6");
    await expect(page.getByText("10分のあいだに、ゲートウェイは何回送る？")).toBeVisible();
    await expect(page.getByTestId("mq-predict")).toContainText("10分ちょうどの回は数えない");
    await predict(page, "5回", "15回です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await page.getByRole("button", { name: "1回送る", exact: true }).click();
    await expect(page.getByTestId("mq-result")).toContainText("200 を返した");
    await inGroup(page, "送り方", "MQTT").click();
    await page.getByRole("button", { name: "1回送る", exact: true }).click();
    await expect(page.getByTestId("mq-result")).toContainText("届いたアプリ: 保存アプリ");
    await expect(page.getByTestId("mq-result")).not.toContainText("画面アプリ");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "画面アプリ", "AHU-1 のトピックを購読").click();
    await page.getByRole("button", { name: "1回送る", exact: true }).click();
    await expect(page.getByTestId("mq-result")).toContainText("保存アプリ・画面アプリ");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("ブローカー");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("mq-check")).toContainText("分析アプリ: 購読 site1/AHU-7/RA-T");
    await check(
      page,
      "説明",
      /1回の publish で、保存アプリと画面アプリの両方に届きます/,
      /分析アプリも同じ MQTT のサーバーにつないでいるので/,
      "AHU-1 の還気温度のトピックを購読しているアプリ",
    );
    await term(
      page,
      "MQTT で、publish された値を受け取り、そのトピックを購読しているクライアントへ配る、間に立つサーバーを、何と呼ぶでしょう？",
      "ブリッジ",
      "ブローカー",
      "HTTPS の POST だけで送り",
    );
    await finish(page, "6-6", "T6-BROKER-01", "7-1");
  });
});
