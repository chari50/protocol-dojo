import { expect, type Page, test } from "@playwright/test";

/** 2-5 (bulk), 3-5 (verify) and 3-6 (whois), walked to the end. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function finishTerm(page: Page, wrong: string, right: string, name: string) {
  await expect(kicker(page)).toContainText("4 / 4");
  await page.getByRole("button", { name: wrong, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: right, exact: true }).click();
  await expect(page.locator(".tp-name")).toContainText(name);
  await page.getByRole("button", { name: "今日はここまで" }).click();
  await expect(page).toHaveURL(/#\/$/);
}

test.describe("unit 2-5", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("reads 500 registers one by one, in blocks, and one past the limit", async ({ page }) => {
    await page.goto("./#/u/2-5");

    // ---- 予想: version a, 500 points every second
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("500点を1点ずつ読む。1周は1秒に収まる？")).toBeVisible();
    await expect(page.getByTestId("bk-predict")).toContainText("返事まで: 1回 0.05秒");
    await expect(page.getByTestId("bk-predict")).not.toContainText("25");
    await page.getByRole("button", { name: "収まる", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("収まりません。");
    await expect(page.locator(".wo-reveal")).toContainText("25秒");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    const round = page.getByRole("button", { name: "1周読む", exact: true });
    const more = page.getByRole("button", { name: "1回に読む数を増やす" });
    await round.click();
    await expect(page.getByTestId("bk-round")).toContainText("500回");
    await expect(page.getByTestId("bk-fb")).toContainText("1周は 25秒");
    await expect(page.getByTestId("bk-fb")).toContainText("間に合わなかった回を飛ばし");
    await more.click();
    await more.click();
    await more.click();
    await expect(page.getByTestId("bk-per")).toContainText("1回に 64個");
    await round.click();
    await expect(page.getByTestId("bk-round")).toContainText("8回");
    await expect(page.getByTestId("bk-fb")).toContainText("既定の数");
    await expect(next(page)).toBeDisabled();
    await more.click();
    await more.click();
    await expect(page.getByTestId("bk-per")).toContainText("1回に 126個");
    await round.click();
    await expect(page.getByTestId("bk-round")).toContainText("3回は例外 03");
    await expect(page.getByTestId("bk-round")).toContainText("122個（アドレス 378〜499）");
    await expect(page.getByTestId("bk-fb")).toContainText("1〜125 個");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.getByTestId("bk-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("bk-check")).toContainText("アドレス 0〜299");
    await expect(page.getByText("誤っている設計はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: /1周の要求は5回/ }).click();
    await expect(page.getByText("その設計は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /125個ずつ2回/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("125個まで");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "フェイルオーバー", "まとめ読み", "これをまとめ読み（block read。");
    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual(["T2-BULK-01"]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["2-5", "3-1"]]);
  });
});

test.describe("unit 3-5", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("compares the listed points with the meter and finds the shifted rows", async ({ page }) => {
    await page.goto("./#/u/3-5");

    // ---- 予想: version a, the shifted address holds another point
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("資料の番地が1つずれた給気温度を、資料どおりに読むと？")).toBeVisible();
    await expect(page.getByTestId("vf-predict")).toContainText("資料では番地 2、機器では番地 1");
    await expect(page.getByTestId("vf-predict")).not.toContainText("7.9");
    await page.getByRole("button", { name: "例外の返事が届く", exact: true }).click();
    await page.getByRole("button", { name: "確信ありで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("別の点の値が届きます。");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 2");
    const nextRow = page.getByRole("button", { name: "次の点を選ぶ" });
    const measure = page.getByRole("button", { name: "計器で測る", exact: true });
    const judge = (ok: boolean) =>
      page
        .getByRole("group", { name: "読んだ値と計器" })
        .getByRole("button", { name: ok ? "合う" : "合わない", exact: true });
    // 還気温度 agrees
    await measure.click();
    await expect(page.getByTestId("vf-fb")).toContainText("携帯の計器は 24.8℃");
    await judge(true).click();
    await expect(page.getByTestId("vf-fb")).toContainText("そうです。");
    // 給気温度 does not; a wrong pick is told
    await nextRow.click();
    await expect(page.getByTestId("vf-row")).toContainText("給気温度");
    await measure.click();
    await judge(true).click();
    await expect(page.getByTestId("vf-fb")).toContainText("もう一度くらべましょう。");
    await judge(false).click();
    await expect(page.getByTestId("vf-fb")).toContainText("隣の番地も読んでみましょう。");
    await page.getByRole("button", { name: "番地 12 を読む", exact: true }).click();
    await expect(page.getByTestId("vf-io")).toContainText("アドレス 12");
    await expect(page.getByTestId("vf-fb")).toContainText("機器では番地 12 にあります");
    for (let i = 0; i < 2; i++) {
      await nextRow.click();
      await measure.click();
      await judge(false).click();
    }
    await expect(page.getByTestId("task-count")).toContainText("2 / 2");
    await expect(page.getByTestId("vf-done")).toContainText("計器とくらべ終えました");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("vf-check")).toContainText("機器 1201");
    await expect(page.getByText("誤っている手順はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: "この情報では決められない" }).click();
    await page.getByRole("button", { name: /0〜50℃ の範囲に入っていれば/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("±0.5℃ で合うか");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "疎通確認", "照合", "これを照合（verification。");
    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T3-VERIFY-01",
    ]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["3-5", "3-6"]]);
  });
});

test.describe("unit 3-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("sends Who-Is with ranges and reads AHU-1 directly", async ({ page }) => {
    await page.goto("./#/u/3-6");

    // ---- 予想: version a, 1201〜1203
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("範囲 1201〜1203 の Who-Is。返事をする機器は何台？")).toBeVisible();
    await expect(page.getByTestId("wh-predict")).toContainText("1203");
    await expect(page.getByTestId("wh-predict")).not.toContainText("返事");
    await page.getByRole("button", { name: "2台", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("3台です。");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    const send = page.getByRole("button", { name: "Who-Is を送る", exact: true });
    const nextRange = page.getByRole("button", { name: "次の範囲にする" });
    await send.click();
    await expect(page.getByTestId("wh-fb")).toContainText("7台がみな返事をしました");
    await nextRange.click();
    await nextRange.click();
    await expect(page.getByTestId("wh-range")).toContainText("1201〜1201");
    await send.click();
    await expect(page.getByTestId("wh-fb")).toContainText("放送は 7台すべてに着きました");
    await expect(page.getByTestId("wh-fb")).toContainText("1台（AHU-1）");
    await nextRange.click();
    await nextRange.click();
    await expect(page.getByTestId("wh-range")).toContainText("5000〜5099");
    await send.click();
    await expect(page.getByTestId("wh-fb")).toContainText("返事は1つも来ませんでした");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "AHU-1 を直接読む", exact: true }).click();
    await expect(page.getByTestId("wh-io")).toContainText("192.0.2.21");
    await expect(page.getByTestId("wh-fb")).toContainText("放送にならず");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.getByTestId("wh-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("wh-check")).toContainText("VAV-31");
    await page.getByRole("button", { name: /7台すべてに着きます/ }).click();
    await expect(page.getByText("その手順は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /範囲を付けない Who-Is を送り/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("Who-Is を送らずに直接読みます");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "I-Have", "I-Am", "これを I-Am と呼びます。");
    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual(["T3-IAM-01"]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["3-6", "4-1"]]);
  });
});
