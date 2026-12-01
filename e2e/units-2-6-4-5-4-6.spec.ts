import { expect, type Page, test } from "@playwright/test";

/** 2-6 (readfail), 4-5 (float32) and 4-6 (signed), walked to the end. */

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

async function completed(page: Page, id: string, term: string, nextId: string) {
  const log = await events(page);
  expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([term]);
  expect(
    log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
  ).toEqual([[id, nextId]]);
}

test.describe("unit 2-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("reads the meter refused, silent and with exception 02", async ({ page }) => {
    await page.goto("./#/u/2-6");

    // ---- 予想: version a, the meter does not answer
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(
      page.getByText("電力量計が要求に返事をしない。この1回の読み取りで、送る要求は全部で何回？"),
    ).toBeVisible();
    await expect(page.getByTestId("fl-predict")).toContainText("retries 2");
    await page.getByRole("button", { name: "1回", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("3回です。");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    const read = page.getByRole("button", { name: "1回読む", exact: true });
    const more = page.getByRole("button", { name: "次の様子にする" });
    await read.click();
    await expect(page.getByTestId("fl-lines")).toContainText('"quality": "good"');
    await more.click();
    await read.click();
    await expect(page.getByTestId("fl-lines")).toContainText("could not connect to 192.0.2.160:502");
    await expect(page.getByTestId("fl-result")).toContainText("要求は 0回");
    await more.click();
    await read.click();
    await expect(page.getByTestId("fl-lines")).toContainText("timeout after 5.0s");
    await expect(page.getByTestId("fl-result")).toContainText("18秒");
    await expect(next(page)).toBeDisabled();
    await more.click();
    await read.click();
    await expect(page.getByTestId("fl-lines")).toContainText("exception_code=2");
    await expect(page.getByTestId("fl-lines")).toContainText('"value": null');
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.getByTestId("fl-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByText("誤っている対応はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: /send_comm_error_quality/ }).click();
    await expect(page.getByText("その対応は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /0 kW に置き換えて/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("0 に置き換えず");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "例外処理", "例外応答", "これを例外応答（exception response）");
    await completed(page, "2-6", "T2-EXCRESP-01", "3-1");
  });
});

test.describe("unit 4-5", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("tries the four orders and finds the one the thermometer agrees with", async ({ page }) => {
    await page.goto("./#/u/4-5");

    // ---- 予想: version a, 23.5 read the other way round
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("23.5℃ の float32 を、2つのレジスタの順を逆にして読むと？")).toBeVisible();
    await expect(page.getByTestId("fx-predict")).toContainText("41BC 0000");
    await expect(page.getByTestId("fx-predict")).not.toContainText("e-41");
    await page.getByRole("button", { name: "元の値に近い数", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("2.36e-41");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    const orders = page.getByRole("group", { name: "並べ方" });
    await orders.getByRole("button", { name: "ABCD", exact: true }).click();
    await expect(page.getByTestId("fx-result")).toContainText("2.36e-41");
    await expect(page.getByTestId("fx-result")).toContainText("指数の8ビットがすべて 0");
    await expect(page.getByTestId("fx-bits")).toContainText("00000000");
    await orders.getByRole("button", { name: "BADC", exact: true }).click();
    await orders.getByRole("button", { name: "DCBA", exact: true }).click();
    await expect(next(page)).toBeDisabled();
    await orders.getByRole("button", { name: "CDAB", exact: true }).click();
    await expect(page.getByTestId("fx-result")).toContainText("word_order little");
    await expect(page.getByTestId("fx-fb")).toContainText("合いました");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.getByTestId("fx-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("fx-check")).toContainText("2.72e+23 kW");
    await page.getByRole("button", { name: /valid_max/ }).click();
    await expect(page.getByText("その対応は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /交換を手配/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("4つの並べ方で読み直し");
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "丸め誤差", "非正規化数", "これを非正規化数（subnormal number）");
    await completed(page, "4-5", "T4-SUBNORMAL-01", "4-6");
  });
});

test.describe("unit 4-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("reads the winter morning as uint16 and int16", async ({ page }) => {
    await page.goto("./#/u/4-6");

    // ---- 予想: version a, 65521
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("外気温のレジスタが 65521。int16 で読むと、どんな整数？")).toBeVisible();
    await page.getByRole("button", { name: "65521", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("−15 です。");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    const types = page.getByRole("group", { name: "data_type" });
    await types.getByRole("button", { name: "uint16", exact: true }).click();
    await expect(page.getByTestId("sg-table")).toContainText("6552.1℃");
    await types.getByRole("button", { name: "int16", exact: true }).click();
    await expect(page.getByTestId("sg-table")).toContainText("−1.5℃");
    await expect(page.getByTestId("sg-table")).toContainText("−10.0℃");
    await expect(next(page)).toBeDisabled();
    const later = page.getByRole("button", { name: "次の回を開く" });
    await later.click();
    await later.click();
    await later.click();
    await expect(page.getByTestId("sg-line")).toContainText("65521 − 65536 = −15");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.getByTestId("sg-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await page.getByRole("button", { name: /積算電力量/ }).click();
    await expect(page.getByText("その設定は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /冷凍倉庫/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("data_type に int16");
    await next(page).click();

    // ---- 用語
    await finishTerm(page, "1の補数", "2の補数", "これを2の補数（two's complement）");
    await completed(page, "4-6", "T4-TWOSCOMP-01", "4-7");
  });
});
