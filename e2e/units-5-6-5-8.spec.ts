import { expect, type Page, test } from "@playwright/test";

/** Units 5-6 (clock) and 5-8 (statusmap), walked to the end. */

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

const inGroup = (page: Page, group: string, name: string | RegExp) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: typeof name === "string" });

test.describe("units 5-6 and 5-8", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("5-6: the order predicted, GW-2's clock shifted both ways and fixed, then one gateway's window", async ({
    page,
  }) => {
    await page.goto("./#/u/5-6");
    await expect(page.getByText("DB で、P-1 の故障と給気温度の上がり始めは、どう並ぶ？")).toBeVisible();
    await expect(page.getByTestId("ck-predict")).toContainText("自分の時計で付ける");
    await predict(page, "故障が2分前", "故障が2分あとです。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(page.getByTestId("ck-fb")).toContainText("2台とも時計が合っています");
    await inGroup(page, "GW-2 の時計", "+4分").click();
    await expect(page.getByTestId("ck-fb")).toContainText("後ろに並び");
    await expect(page.getByTestId("ck-table").locator("tbody tr").nth(4)).toContainText("10:06");
    await inGroup(page, "GW-2 の時計", "−4分").click();
    await expect(page.getByTestId("ck-fb")).toContainText("received_ts より4分前");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "GW-2 の時計", "合わせる").click();
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("NTP");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("ck-check")).toContainText("14:00 ちょうどは入れない");
    await check(
      page,
      "説明",
      /前後は入れ替わりません/,
      /13:00〜14:00 の平均に入る値は変わりません/,
      "12:55〜13:54 に読んだ値",
    );
    await term(
      page,
      "ゲートウェイなどの機械が、ネットワークの先のサーバーに時刻を問い合わせて、自分の時計を合わせるための決まりを、何と呼ぶでしょう？",
      "Syslog",
      "NTP",
    );
    await expect(page.locator(".sf-product")).toContainText("chronyd");
    await finish(page, "5-6", "T5-NTP-01", "5-7");
  });

  test("5-6: a reload keeps GW-2's clock", async ({ page }) => {
    await page.goto("./#/u/5-6");
    await predict(page, "わからない", "故障が2分あとです。");
    await inGroup(page, "GW-2 の時計", "+4分").click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.getByTestId("ck-fb")).toContainText("後ろに並び");
  });

  test("5-8: the quality predicted, the table filled from the bits and the StatusCode, then the fourth bit", async ({
    page,
  }) => {
    await page.goto("./#/u/5-8");
    await expect(page.getByText("還気温度に FAULT が立った。送る quality は？")).toBeVisible();
    await expect(page.getByTestId("sm-predict")).toContainText("bad＝使えない");
    await predict(page, "comm_error", "bad です。");

    await expect(page.getByTestId("task-count")).toContainText("0 / 6");
    await inGroup(page, "AHU-1 のビット", /^IN_ALARM/).click();
    await expect(page.getByTestId("sm-out")).toContainText("quality uncertain");
    await inGroup(page, "AHU-1 のビット", /^FAULT/).click();
    await expect(page.getByTestId("sm-fb")).toContainText("FAULT の bad が先に決まります");
    await inGroup(page, "AHU-1 のビット", /^IN_ALARM/).click();
    await expect(page.getByTestId("sm-out")).toContainText("value 24.3");
    await inGroup(page, "AHU-1 のビット", /^FAULT/).click();
    await inGroup(page, "AHU-1 のビット", /^OVERRIDDEN/).click();
    await expect(page.getByTestId("task-count")).toContainText("4 / 6");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "機器", "R-1（OPC UA）").click();
    await inGroup(page, "R-1 の StatusCode", "Uncertain").click();
    await inGroup(page, "R-1 の StatusCode", "Bad").click();
    await expect(page.getByTestId("sm-out")).toContainText("value null");
    await expect(page.getByTestId("task-count")).toContainText("6 / 6");
    await expect(page.getByTestId("sm-table")).not.toContainText("？");
    await expect(page.locator(".pr-done")).not.toContainText("Status_Flags");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("sm-check")).toContainText("Out_Of_Service");
    await check(page, "説明", /必ず good 以外の quality/, /Out_Of_Service が立っている間も/, "uncertain");
    await term(
      page,
      "BACnet のオブジェクトが、値とは別に持つ、警報・故障・上書き・切り離しの4つのビットを並べたプロパティを、何と呼ぶでしょう？",
      "Event_Enable",
      "Status_Flags",
    );
    await expect(page.locator(".sf-product")).toContainText("read_status_flags");
    await finish(page, "5-8", "T5-STATUSFLAGS-01", "6-1");
  });

  test("5-8: a reload keeps the bits", async ({ page }) => {
    await page.goto("./#/u/5-8");
    await predict(page, "わからない", "bad です。");
    await inGroup(page, "AHU-1 のビット", /^FAULT/).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 6");
    await expect(page.getByTestId("sm-out")).toContainText("quality bad");
  });
});
