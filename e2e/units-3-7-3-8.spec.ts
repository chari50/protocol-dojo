import { expect, type Page, test } from "@playwright/test";

/** Units 3-7 (uanames) and 3-8 (oidtree), walked to the end. */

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

async function check(page: Page, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText("誤っている設定はどれでしょう？")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText("その設定は合っています。", { exact: false })).toBeVisible();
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

const pick = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true }).click();
const treeItem = (page: Page, tree: string, i: number) =>
  page.getByRole("list", { name: tree }).getByRole("button").nth(i);

test.describe("units 3-7 and 3-8", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("3-7: the namespace index predicted, the tree walked, then the DisplayName mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/3-7");
    await expect(page.getByText("更新後、AHU-1 の還気温度を指す ns は何番？")).toBeVisible();
    await expect(page.getByTestId("ua-after")).toContainText("urn:vendor:energy");
    await predict(page, "ns=2", "ns=4 です。");

    const names = page.getByTestId("ua-names");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await treeItem(page, "サーバーの木", 2).click();
    await expect(names).toContainText("ns=2;s=AHU-1.RA-T");
    await expect(names).toContainText("urn:dojo:bldg-a");
    await treeItem(page, "サーバーの木", 5).click();
    await expect(names).toContainText("ns=2;i=5101");
    await expect(names).toContainText("2:RA-T");
    await expect(next(page)).toBeDisabled();
    // The language is switched on AHU-4's point first: the task asks for AHU-1's kept open.
    await pick(page, "頼む言語", "English");
    await expect(names).toContainText("Return air temperature");
    await expect(page.getByTestId("task-count")).toContainText("2 / 3");
    await treeItem(page, "サーバーの木", 2).click();
    await expect(names).toContainText("ns=2;s=AHU-1.RA-T");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).toContainText("3つをためしました");
    await expect(page.locator(".pr-done")).not.toContainText("NodeId");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("ua-check")).toContainText("空調機 AHU-4 › 還気温度");
    await check(
      page,
      /属性の欄にあった ns=2;s=AHU-1.RA-T を、そのまま書きます/,
      /node_id 列に DisplayName の「還気温度」を書けば/,
      "属性の欄の ns=2;s=AHU-1.RA-T",
    );
    await term(
      page,
      "OPC UA で、名前空間の番号と識別子を組にして、サーバーの中の項目を1つに決めるもの（ns=2;i=5101 など）を、何と呼ぶでしょう？",
      "エンドポイント",
      "NodeId",
      "node_id 列に NodeId を",
    );
    await finish(page, "3-7", "T3-NODEID-01", "3-8");
  });

  test("3-8: the row index predicted, Get tried four ways, then the sysUpTime mistake", async ({ page }) => {
    await page.goto("./#/u/3-8");
    await expect(page.getByText("UPS-1 の出力の3相目の電圧。Get する OID の末尾は？")).toBeVisible();
    await expect(page.getByTestId("oid-predict")).toContainText("1.3.6.1.2.1.33.1.4.4.1.2");
    await predict(page, ".0", ".3 です。");

    const answer = page.getByTestId("oid-answer");
    const get = () => page.getByRole("button", { name: "Get する", exact: true }).click();
    await expect(answer).toContainText("まだ送っていません");
    await treeItem(page, "UPS-1 の木", 2).click();
    await pick(page, "番号の後ろに付けるもの", ".0");
    await expect(page.getByTestId("oid-to-send")).toContainText("1.3.6.1.2.1.33.1.2.7.0");
    await get();
    await expect(answer).toContainText("値 24 ℃");
    await treeItem(page, "UPS-1 の木", 7).click();
    await get();
    await expect(answer).toContainText("noSuchInstance");
    await pick(page, "番号の後ろに付けるもの", ".2");
    await get();
    await expect(answer).toContainText("値 201 V");
    await expect(next(page)).toBeDisabled();
    await treeItem(page, "UPS-1 の木", 0).click();
    await pick(page, "番号の後ろに付けるもの", "なし");
    await get();
    await expect(answer).toContainText("noSuchObject");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).not.toContainText("MIB");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("oid-check")).toContainText("sysUpTime 1.3.6.1.2.1.1.3");
    await check(
      page,
      /出力の相の数は1台に1つだけの値なので/,
      /sysUpTime は、末尾の .0 を付けずに/,
      "1.3.6.1.2.1.1.3.0",
    );
    await term(
      page,
      "SNMP の機器が持つ値ごとに、OID の番号・名前・型・意味など（単位を書くこともあります）を決めた定義（RFC 1628 の UPS の定義など）を、何と呼ぶでしょう？",
      "データシート",
      "MIB",
      "MIB の名前では書けません",
    );
    await finish(page, "3-8", "T3-MIB-01", "4-1");
  });

  test("3-8: a reload keeps the picks and the last Get", async ({ page }) => {
    await page.goto("./#/u/3-8");
    await predict(page, "わからない", ".3 です。");
    await treeItem(page, "UPS-1 の木", 7).click();
    await pick(page, "番号の後ろに付けるもの", ".2");
    await page.getByRole("button", { name: "Get する", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("oid-answer")).toContainText("値 201 V");
    await expect(
      page.getByRole("group", { name: "番号の後ろに付けるもの" }).getByRole("button", { name: ".2" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
