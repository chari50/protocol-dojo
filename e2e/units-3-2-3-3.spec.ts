import { expect, type Page, test } from "@playwright/test";

/** The theme-3 units 3-2 (mbtable) and 3-3 (mbaddress), walked to the end in order. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = {
  type: string;
  unit_id: string | null;
  content_ver: number | null;
  payload: Record<string, unknown>;
};
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function predict(page: Page, option: string, answerHas: string) {
  await expect(kicker(page)).toContainText("1 / 4");
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  await expect(page.getByRole("button", { name: "わからない", exact: true })).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "たぶんで決定" }).click();
  await expect(page.locator(".wo-reveal")).toContainText(answerHas);
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

async function check(page: Page, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText("誤っている設定はどれでしょう？")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText("その設定は合っています。", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

async function term(page: Page, question: string, name: string, wrongWord: string, word: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
  await expect(page.locator(".wo-tomorrow")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

const fc = (page: Page, code: string) => page.locator(".mb-fc", { hasText: code });

async function readAt(page: Page, address: string) {
  await page.getByLabel("要求のアドレス").fill(address);
  await page.getByRole("button", { name: "読む", exact: true }).click();
}

test.describe("units 3-2 and 3-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 3-2 and 3-3 in order", async ({ page }) => {
    await page.goto("./#/u/3-2");

    // ---- 3-2: the four tables and the read function codes
    await expect(
      page.getByText("入力レジスタの外気温度は、保持レジスタと同じ機能コードで読む？"),
    ).toBeVisible();
    await predict(page, "同じ機能コードで読む", "別の機能コードで読みます。");
    await expect(page.getByTestId("mt-card")).toContainText("外気温度");
    // The first card starts from the AI's setting (03): the only button until it is read.
    await expect(page.locator(".mb-fc")).toHaveCount(1);
    await expect(page.locator(".mb-ai")).toContainText("03 で読む");
    await fc(page, "03").click();
    // The holding register of the same number answers, with no exception.
    await expect(page.getByTestId("mt-req")).toHaveText("機能コード 03・アドレス 4（表の中の 5番）");
    await expect(page.getByTestId("mt-fb")).toContainText("AIの設定の 03（Read Holding Registers）");
    await expect(page.getByTestId("mt-fb")).toContainText("室温の設定値");
    await expect(page.getByTestId("mt-fb")).toContainText("26.0℃");
    await expect(page.getByTestId("read-count")).toContainText("0 / 4");
    // Now the four buttons, with the numbers only (the English names come in the replies).
    await expect(page.locator(".mb-fc")).toHaveCount(4);
    await expect(page.locator(".mb-fc").first()).toHaveText("01");
    // 01 on it: there is no coil 5, so exception 02.
    await fc(page, "01").click();
    await expect(page.getByTestId("mt-fb")).toContainText("0x81");
    await expect(page.getByTestId("mt-fb")).toContainText("ILLEGAL DATA ADDRESS");
    await fc(page, "04").click();
    await expect(page.getByTestId("mt-fb")).toContainText("12.3℃");
    await expect(page.locator('.nc-list li[data-point="oat"] .tx')).toContainText("input_register");
    for (const [name, code] of [
      ["室温の設定値", "03"],
      ["ファンの運転状態", "02"],
      ["ファンの運転指令", "01"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("mt-card")).toContainText(name);
      await fc(page, code).click();
      await expect(page.getByTestId("mt-fb")).toContainText("そうです。");
    }
    await expect(page.locator(".pr-done")).toContainText("機能コード");
    await expect(page.getByTestId("read-count")).toContainText("4 / 4");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(page, /ファンの運転状態は、機能コード 02/, /外気温度は、機能コード 03/, "機能コード 04");
    await term(
      page,
      "Modbus の要求で、何をしてほしいかを表す番号（01 や 03 など）を、何と呼ぶでしょう？",
      "これを機能コードと呼びます。",
      "アドレス",
      "機能コード",
    );
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 3-3: the document's number and the request's address
    await expect(page).toHaveURL(/#\/u\/3-3$/);
    await expect(
      page.getByText("資料に「40001」と書かれた給気温度の設定値。要求に書くアドレスは？"),
    ).toBeVisible();
    await predict(page, "40001", "0 です。");
    await expect(page.getByTestId("ma-doc")).toHaveText("室温の設定値　40002");
    await expect(page.getByTestId("ma-fc")).toContainText("機能コード 03");
    // The number in the table (2) reads the neighbour; the number as written, exception 02.
    await readAt(page, "2");
    await expect(page.getByTestId("ma-fb")).toContainText("1ずれて、隣の点を読んでいます。");
    await readAt(page, "40002");
    await expect(page.getByTestId("ma-fb")).toContainText("例外応答");
    await readAt(page, "1");
    await expect(page.getByTestId("ma-fb")).toContainText("頭の 4 は保持レジスタ");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.getByTestId("ma-doc")).toHaveText("外気温度　300003");
    await expect(page.getByTestId("ma-fc")).toContainText("機能コード 04");
    await readAt(page, "300003");
    await expect(page.getByTestId("ma-fb")).toContainText("0〜65535");
    await readAt(page, "2");
    await expect(page.getByTestId("ma-doc")).toHaveText("還気湿度　入力レジスタ アドレス 3");
    await expect(next(page)).toBeDisabled();
    await readAt(page, "2");
    await expect(page.getByTestId("ma-fb")).toContainText("はじめから0始まりで書いています");
    await readAt(page, "3");
    await expect(page.locator(".pr-done")).toContainText("オフセット");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(page, /外気温度は、機能コード 04/, /アドレス 40001 を読みます/, "アドレス 0");
    await term(
      page,
      "要求に書く、表の先頭から0で数えた位置を、何と呼ぶでしょう？",
      "これを要求のアドレスと呼びます。",
      "機能コード",
      "要求のアドレス",
    );
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    const terms = log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id);
    expect(terms).toEqual(["T3-FUNCCODE-01", "T3-REQADDR-01"]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([
      ["3-2", "3-3"],
      ["3-3", "4-4"],
    ]);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(2);
  });

  test("a reload mid-unit keeps the documents read", async ({ page }) => {
    await page.goto("./#/u/3-3");
    await predict(page, "わからない", "0 です。");
    await readAt(page, "1");
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.getByTestId("ma-doc")).toHaveText("外気温度　300003");
  });
});
