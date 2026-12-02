import { expect, type Page, test } from "@playwright/test";

/** Units 8-4 (guards) and 8-5 (segment), walked to the end. */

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

test.describe("units 8-4 and 8-5", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("8-4: where the SET stops predicted, each guard taken off once, then the user R-1 is given", async ({
    page,
  }) => {
    await page.goto("./#/u/8-4");
    await expect(page.getByText("UPS-1 に向けたこの SET は、どこで止まる？")).toBeVisible();
    await expect(page.getByTestId("gd-predict")).toContainText("GW-1 のプログラムは SET を送らない");
    await predict(page, "ゲートウェイの守りで止まる", "答えは「相手の機器（UPS-1）の守りで止まる」です。");

    const guards = "守り（押すと外す・戻す）";
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(page.getByTestId("gd-fb")).toContainText("3つの守りがそろっています");
    await expect(page.getByTestId("gd-list").locator("li").nth(2)).toContainText("サーバーが断る");
    await inGroup(page, guards, /^相手の機器/).click();
    await expect(page.getByTestId("gd-list").locator("li").nth(2)).toContainText("書き換わる");
    await expect(page.getByTestId("gd-fb")).toContainText("書き換わるやりとりが1つあります");
    await inGroup(page, guards, /^相手の機器/).click();
    await inGroup(page, guards, /^ネットワーク/).click();
    await expect(page.getByTestId("gd-list").locator("li").nth(4)).toContainText("書き換わる");
    await inGroup(page, guards, /^ネットワーク/).click();
    await expect(next(page)).toBeDisabled();
    await inGroup(page, guards, /^ゲートウェイ/).click();
    await expect(page.getByTestId("gd-list").locator("li").nth(1)).toContainText("サーバーが断る");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("最小権限");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("gd-check")).toContainText("R-1 のユーザー");
    await check(page, "設計", /読む間隔や点数は/, /管理者のままにします/, "読むことだけを許したユーザー");
    await term(
      page,
      "1つの利用者に許すことを、その仕事に要る範囲までに絞る考え方を、何と呼ぶでしょう？",
      "権限分離",
      "最小権限",
    );
    await expect(page.locator(".sf-product")).toContainText("check_readonly_ast.py");
    await finish(page, "8-4", "T8-LEASTPRIV-01", "8-5");
  });

  test("8-4: a reload keeps the guards", async ({ page }) => {
    await page.goto("./#/u/8-4");
    await predict(page, "わからない", "答えは「相手の機器（UPS-1）の守りで止まる」です。");
    await page
      .getByRole("group", { name: "守り（押すと外す・戻す）" })
      .getByRole("button", { name: /^相手の機器/ })
      .click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.getByTestId("gd-fb")).toContainText("外した守り: 相手の機器（サーバー）");
  });

  test("8-5: the count predicted, rule lines added, one inbound tried and taken off, then AHU-1", async ({
    page,
  }) => {
    await page.goto("./#/u/8-5");
    await expect(
      page.getByText("この規則のとき、下のア〜オの通信のうち、相手に届くのはいくつ？"),
    ).toBeVisible();
    await expect(page.getByTestId("sg-predict")).toContainText("規則に書かなくても通す");
    await predict(page, "2つ", "3つです。");

    const rules = "規則の行（押すと足す・外す）";
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    await expect(page.getByTestId("sg-list").locator("li").nth(2)).toContainText("届く（境目を通らない）");
    await inGroup(page, rules, /^GW-1 → API/).click();
    await expect(page.getByTestId("sg-list").locator("li").nth(1)).toContainText("届く（返事）");
    await expect(page.getByTestId("sg-fb")).toContainText("行を足さなくても GW-1 に届きます");
    await inGroup(page, rules, /^事務のパソコン → GW-1/).click();
    await inGroup(page, rules, /^インターネット → GW-1/).click();
    await expect(page.getByTestId("sg-list").locator("li").nth(4)).toContainText("届く（行に当たる）");
    await expect(page.getByTestId("task-count")).toContainText("3 / 4");
    await expect(next(page)).toBeDisabled();
    await inGroup(page, rules, /^インターネット → GW-1/).click();
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).not.toContainText("ステートフル");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("sg-check")).toContainText("AHU-1");
    await check(
      page,
      "設定",
      /同じネットの中の通信で/,
      /AHU-1 の 47808 番へ向かう通信を通す行を足します/,
      "足しません",
    );
    await term(
      page,
      "ファイアウォールが、内側から始めた通信を覚えておき、その通信への返事を、規則に書かなくても通す働きを、何と呼ぶでしょう？",
      "パケットフィルタリング",
      "ステートフルインスペクション",
    );
    await expect(page.locator(".sf-product")).toContainText("127.0.0.1");
    await finish(page, "8-5", "T8-STATEFUL-01", "8-6");
  });

  test("8-5: a reload keeps the rule lines", async ({ page }) => {
    await page.goto("./#/u/8-5");
    await predict(page, "わからない", "3つです。");
    await page
      .getByRole("group", { name: "規則の行（押すと足す・外す）" })
      .getByRole("button", { name: /^GW-1 → API/ })
      .click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("1 / 4");
    await expect(page.getByTestId("sg-list").locator("li").nth(1)).toContainText("届く（返事）");
  });
});
