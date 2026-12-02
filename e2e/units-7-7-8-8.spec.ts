import { expect, type Page, test } from "@playwright/test";

/** Units 7-7 (semtags) and 8-8 (opcsec), walked to the end. */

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

async function term(page: Page, questionHas: string, wrongWord: string, word: string, productHas: string) {
  await expect(page.locator(".wo-name")).toContainText(questionHas);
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

test.describe("units 7-7 and 8-8", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("7-7: points counted by markers, name and marker search compared, then the D館 RA-T", async ({
    page,
  }) => {
    await page.goto("./#/u/7-7");
    await expect(page.getByText("印「return air temp sensor」で探した。拾う点はいくつ？")).toBeVisible();
    await expect(page.getByTestId("sm-predict")).toContainText("北空調機 還気温度");
    await predict(page, "1点", "3点です。");

    const ret = "return air temp sensor";
    const dis = "discharge air temp sensor";
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await inGroup(page, "探し方", "名前に RA-T を含む点を探す").click();
    await expect(page.getByTestId("sm-result")).toContainText("AHU-1.RA-T");
    await expect(page.getByTestId("sm-result")).toContainText("拾わなかった点: B館");
    await inGroup(page, "AHU-1.RA-T の印", ret).click();
    await inGroup(page, "北空調機 還気温度 の印", ret).click();
    await inGroup(page, "探し方", `印「${ret}」で探す`).click();
    await expect(page.getByTestId("sm-result")).toContainText("（2点）");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "AHU-1.SA-T の印", dis).click();
    await inGroup(page, "探し方", `印「${ret}」で探す`).click();
    await expect(page.getByTestId("sm-result")).toContainText(`印は ${dis}`);
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("意味");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("sm-check")).toContainText("空調3.RA-T");
    await check(
      page,
      "説明",
      /名前は建物ごとに作り手が決めるので/,
      /D館の 空調3\.RA-T も、名前に RA-T があるので/,
      "D館の点の一覧で室温",
    );
    await term(page, "これを何と呼ぶでしょう？", "命名規則", "意味モデル", "semantic_tags");
    await finish(page, "7-7", "T7-SEMANTIC-01", "8-1");
  });

  test("8-8: readable pairs counted, four reads tried, then the recreated certificate", async ({ page }) => {
    await page.goto("./#/u/8-8");
    await expect(page.getByText("示された組のうち、途中で写した人に値が読める組はいくつ？")).toBeVisible();
    await expect(page.getByTestId("oc-predict")).toContainText("Basic256Sha256 ／ Sign");
    await predict(page, "1つ", "3つです。");

    const read = () => page.getByRole("button", { name: "1回読む", exact: true }).click();
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    await read();
    await expect(page.getByTestId("oc-result")).toContainText("写した人に見える値: 23.5");
    await inGroup(page, "暗号の方式", "Basic256Sha256").click();
    await inGroup(page, "守り方", "Sign").click();
    await read();
    await expect(page.getByTestId("oc-result")).toContainText("署名が合わないので");
    await inGroup(page, "守り方", "SignAndEncrypt").click();
    await read();
    await expect(page.getByTestId("oc-result")).toContainText("写した人に見える値: なし");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, "相手", "なりすました機械").click();
    await read();
    await expect(page.getByTestId("oc-result")).toContainText("つながずに止めた");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).not.toContainText("ポリシー");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("oc-check")).toContainText("証明書を作り直した");
    await check(
      page,
      "設定",
      /R-1 の管理者から新しい証明書を受け取り/,
      /つながらない間の対策として/,
      "新しい証明書を管理者から受け取り",
    );
    await term(page, "これを何と呼ぶでしょう？", "セキュリティモード", "セキュリティポリシー", "ADR 0008");
    await finish(page, "8-8", "T8-SECPOLICY-01", "8-7");
  });
});
