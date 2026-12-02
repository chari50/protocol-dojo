import { expect, type Page, test } from "@playwright/test";

/** Units 6-7 (mqttcut) and 8-6 (snmpwire), walked to the end. */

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

test.describe("units 6-7 and 8-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("6-7: values counted across the cut, three levels tried, then the outbox kept", async ({ page }) => {
    await page.goto("./#/u/6-7");
    await expect(page.getByText("読んだ12個の値のうち、MQTT のサーバーに届くのはいくつ？")).toBeVisible();
    await expect(page.getByTestId("qc-predict")).toContainText("GW-1 は outbox を持たず、メモリにもためない");
    await predict(page, "9個", "8個です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    const run = () => page.getByRole("button", { name: "切って、つなぎ直す", exact: true }).click();
    await run();
    await expect(page.getByTestId("qc-result")).toContainText("保存アプリに届いた 13:20 の値: 0回");
    await inGroup(page, "段階", "1").click();
    await inGroup(page, "切れる所", "サーバーに着いたあと（返事が戻る前）").click();
    await run();
    await expect(page.getByTestId("qc-result")).toContainText("保存アプリに届いた 13:20 の値: 2回");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "段階", "2").click();
    await run();
    await expect(page.getByTestId("qc-result")).toContainText("配り直さなかった");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("QoS");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("qc-check")).toContainText("2時間止まる");
    await check(
      page,
      "設計",
      /還気温度は retain を付けて publish します/,
      /届け方の段階を 2 にしたので/,
      "外しません",
    );
    await term(
      page,
      "MQTT で、publish ごとに選ぶ、サーバーとの受け渡しの決まりの段階（0・1・2）を、何と呼ぶでしょう？",
      "DUP",
      "QoS",
      "HTTPS の POST だけで",
    );
    await finish(page, "6-7", "T6-QOS-01", "7-1");
  });

  test("8-6: readable packets counted, v2c and v3 copied, then public kept", async ({ page }) => {
    await page.goto("./#/u/8-6");
    await expect(page.getByText("途中で写したパケットのうち、合言葉が読めるのはいくつ？")).toBeVisible();
    await expect(page.getByTestId("cw-predict")).toContainText("Trap（通知）・v2c ×1");
    await predict(page, "2つ", "5つです。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    const copy = () => page.getByRole("button", { name: "Get を写す", exact: true }).click();
    await copy();
    await expect(page.getByTestId("cw-result")).toContainText("合言葉 public と、電池温度 24 ℃");
    await inGroup(page, "合言葉（v2c のとき）", "Rk7-mq2Lz に変える").click();
    await copy();
    await expect(page.getByTestId("cw-result")).toContainText("変えた合言葉 Rk7-mq2Lz");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "版", "v3（authPriv）").click();
    await copy();
    await expect(page.getByTestId("cw-result")).toContainText("PDU は暗号（読めない）");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("コミュニティ");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("cw-check")).toContainText("書き込みの合言葉 private");
    await check(
      page,
      "設定",
      /すべて設定ファイルに書かず、環境変数から渡します/,
      /UPS-1 の読み取りの合言葉は public のままにします/,
      "推測されにくい文字に変え",
    );
    await term(
      page,
      "SNMP v2c で、メッセージに平文で添え、受けた側が、答えるか・何を許すかを決めるのに使う文字列を、何と呼ぶでしょう？",
      "コンテキスト名",
      "コミュニティ",
      "v2c と v3 で読みます",
    );
    await finish(page, "8-6", "T8-COMMUNITY-01", "8-7");
  });
});
