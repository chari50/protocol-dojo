import { expect, type Page, test } from "@playwright/test";

/** Theme 4: 4-1 (raw value), 4-2 (scale) and 4-3 (state values), walked to the end in order. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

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
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText(`その${noun}は合っています。`, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

async function term(page: Page, name: string, wrongWord: string, word: string) {
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
  expect(await noHorizontalScroll(page)).toBe(true);
}

/** Pick `pick` on the card, expecting `fb` (and the card to stay when `stays`). */
async function pickOn(page: Page, card: string, pick: string, fb: string, stays = false) {
  const before = await page.getByTestId(card).textContent();
  await page.getByRole("button", { name: pick, exact: true }).click();
  await expect(page.locator(".pr-fb")).toContainText(fb);
  if (stays) await expect(page.getByTestId(card)).toHaveText(before ?? "");
}

test.describe("units 4-1 to 4-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 4-1, 4-2 and 4-3 in order", async ({ page }) => {
    await page.goto("./#/u/4-1");

    // ---- 4-1: raw value → value, raw next to value in the payload
    await expect(page.getByText("倍率 ×0.1 の還気温度。value は機器が返す数と同じ？")).toBeVisible();
    await predict(page, "同じ数", "違う数です。");
    await expect(page.getByTestId("rv-count")).toContainText("0 / 3");
    await expect(page.getByTestId("rv-card")).toContainText("235");
    await pickOn(page, "rv-card", "235", "機器が返した数のまま", true);
    await pickOn(page, "rv-card", "23.5", "そうです。");
    await expect(page.getByTestId("rv-json")).toContainText('"raw": 235');
    await expect(page.getByTestId("rv-json")).toContainText('"value": 23.5');
    await expect(page.getByTestId("rv-recall")).toContainText("1-8 で組んだ送るデータ");
    await pickOn(page, "rv-card", "58.2", "足す数 −50 がまだです", true);
    await pickOn(page, "rv-card", "8.2", "工学値");
    await expect(next(page)).toBeDisabled();
    await pickOn(page, "rv-card", "1250", "生の値と同じ 1250");
    await expect(page.locator(".pr-done")).toContainText("raw の欄がなく");
    await expect(page.getByTestId("rv-count")).toContainText("3 / 3");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(
      page,
      "設定",
      /外気温度は、scale を 0\.1/,
      /還気温度は、scale を 1 のままにして/,
      "scale を 0.1",
    );
    await term(page, "これを工学値と呼びます。", "生の値", "工学値");
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 4-2: find the scale with a handheld meter
    await expect(page).toHaveURL(/#\/u\/4-2$/);
    await expect(page.getByText("還気温度の読んだ数に ×0.1 を掛けると、計器と合う？")).toBeVisible();
    await predict(page, "合わない", "合います。");
    await expect(page.getByTestId("sf-card")).toContainText("236");
    await pickOn(page, "sf-card", "×1", "倍率を掛け忘れると", true);
    await pickOn(page, "sf-card", "×0.1", "そうです。");
    await expect(page.getByTestId("sf-card")).toContainText("float32");
    await pickOn(page, "sf-card", "×0.1", "1.55℃", true);
    await pickOn(page, "sf-card", "×1", "二重に掛けた");
    await pickOn(page, "sf-card", "×0.01", "そうです。");
    await expect(next(page)).toBeDisabled();
    await pickOn(page, "sf-card", "×0.1", "そうです。");
    await expect(page.locator(".pr-done")).toContainText("scale 列");
    await expect(page.getByTestId("sf-count")).toContainText("4 / 4");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(
      page,
      "設定",
      /冷水入口温度は、points\.csv の scale を 0\.1/,
      /0\.72 として送ります/,
      "scale は 1",
    );
    await term(page, "これを倍率（scale）と呼びます。", "足す数", "倍率");
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 4-3: numbers into words with each device's table
    await expect(page).toHaveURL(/#\/u\/4-3$/);
    await expect(
      page.getByText("空調機 AHU-1 のファンの運転状態が 1 を返した。ファンは動いている？"),
    ).toBeVisible();
    await predict(page, "いいえ", "はい。");
    await expect(page.getByTestId("st-card")).toContainText("コイル 1番");
    await pickOn(page, "st-card", "停止", "対応表で 1 を探しましょう", true);
    await pickOn(page, "st-card", "運転", '"value": true');
    await expect(page.getByTestId("st-card")).toContainText("満水の警報");
    await pickOn(page, "st-card", "満水", "対応表で 1 を探しましょう", true);
    await pickOn(page, "st-card", "正常", "AHU-1 とは意味が違います");
    await pickOn(page, "st-card", "暖房", '"value": 2');
    await pickOn(page, "st-card", "冷房", "多状態値");
    await expect(next(page)).toBeDisabled();
    await pickOn(page, "st-card", "なし", '"value": false');
    await expect(page.locator(".pr-done")).toContainText("true／false");
    await expect(page.getByTestId("st-count")).toContainText("5 / 5");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(page, "説明", /AHU-6 の運転モードが 2 なら/, /AHU-7 のファンの過負荷が 1 なら/, "1 が正常");
    await term(page, "これを多状態値（multi-state）と呼びます。", "入力ビット", "多状態値");
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/(home)?$/);
  });
});
