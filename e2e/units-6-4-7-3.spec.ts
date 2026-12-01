import { expect, type Page, test } from "@playwright/test";

/** Units 6-4 (dedup) and 7-3 (late), walked to the end. */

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

async function term(
  page: Page,
  question: string,
  wrongWord: string,
  word: string,
  productHas: string,
  name = `これを${word}と呼びます。`,
) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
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

test.describe("units 6-4 and 7-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("6-4: the reply lost, four sends compared, then the TCP mistake", async ({ page }) => {
    await page.goto("./#/u/6-4");
    await expect(
      page.getByText("1回目の返事だけが、保存後に消えた。届くまで送り直すと、足していく表は何行？"),
    ).toBeVisible();
    await predict(page, "1行", "2行です。");

    await expect(page.getByTestId("dd-item")).toContainText('"measurement_id"');
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    // Sending with nothing cut is not one of the tasks.
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await expect(page.getByTestId("dd-rows")).toHaveText("1行");
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");

    await pick(page, "切れる所", "帰り（返事）の途中");
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await expect(page.getByTestId("dd-rows")).toHaveText("2行");
    const replyLog = await page.getByTestId("dd-gateway").textContent();
    await expect(page.getByTestId("dd-cloud")).toContainText("返事は途中で消えた");

    await pick(page, "切れる所", "行き（要求）の途中");
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await expect(page.getByTestId("dd-rows")).toHaveText("1行");
    // The gateway's log is the same for both cuts.
    expect(await page.getByTestId("dd-gateway").textContent()).toBe(replyLog);
    await expect(page.getByTestId("dd-cloud")).toContainText("要求が着かなかった");

    await pick(page, "切れる所", "帰り（返事）の途中");
    await pick(page, "受け手", "番号を見る受け口");
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await expect(page.getByTestId("dd-rows")).toHaveText("1行");
    await expect(page.getByTestId("dd-gateway")).toContainText("409 → 届いたとして outbox から消す");
    await expect(next(page)).toBeDisabled();

    await pick(page, "受け手", "点と時刻で上書きする DB");
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await expect(page.getByTestId("dd-rows")).toHaveText("1行");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.locator(".pr-done")).toContainText("4つをためしました");
    await expect(page.locator(".pr-done")).not.toContainText("冪等");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.getByTestId("dd-check")).toContainText("9a7c51d0");
    await expect(page.getByRole("list", { name: "ゲートウェイの記録（この1件）" })).toContainText(
      "2回目: 409",
    );
    await check(
      page,
      "説明",
      /読んだ時刻（timestamp）も、1回目と同じです/,
      /409 は受け付けられなかった返事なので/,
      "届いたとして outbox から消します",
    );
    await term(
      page,
      "同じ要求を2回受けても、サーバーに残る中身（表や DB）が、1回受けたときと同じになる性質を、何と呼ぶでしょう？",
      "到達保証",
      "冪等",
      "Idempotency-Key",
      "これを冪等（べきとう）と呼びます。",
    );
    await finish(page, "6-4", "T6-IDEMP-01", "6-5");
  });

  test("6-4: a reload keeps the picks and the last send", async ({ page }) => {
    await page.goto("./#/u/6-4");
    await predict(page, "わからない", "2行です。");
    await pick(page, "切れる所", "帰り（返事）の途中");
    await page.getByRole("button", { name: "送る", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("dd-rows")).toHaveText("2行");
    await expect(
      page.getByRole("group", { name: "切れる所" }).getByRole("button", { name: "帰り（返事）の途中" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("7-3: the saved mean predicted, the clock and the job tried, then the delayed-job mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/7-3");
    await expect(page.getByText("15:30 に表で見た13時台の平均は、何件の値から出したもの？")).toBeVisible();
    await expect(page.locator(".t7-day figcaption")).toContainText("回線が切れていた時間: 13:35〜15:00");
    await expect(page.getByRole("button", { name: "6件", exact: true })).toBeVisible();
    await predict(page, "6件", "4件です。");

    const mean = page.getByTestId("lt-mean");
    const from = page.getByTestId("lt-from");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(page.getByTestId("lt-rows")).toContainText("（まだ outbox）");
    await pick(page, "集計の作り", "前の1時間を1回");
    await expect(mean).toHaveText("16.3℃");
    await expect(from).toHaveText("3件から・14:10 に計算");
    await pick(page, "時計", "時計 15:30");
    await expect(page.getByTestId("lt-rows")).toContainText("15:00（回線が戻ってすぐ）");
    await expect(page.getByTestId("lt-rows")).not.toContainText("（まだ outbox）");
    await expect(mean).toHaveText("16.3℃");
    await expect(next(page)).toBeDisabled();
    await pick(page, "集計の作り", "毎時、直前の3時間を計算し直す");
    await expect(mean).toHaveText("17.3℃");
    await expect(from).toHaveText("6件から・15:10 に計算");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.locator(".pr-done")).not.toContainText("再集計");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await expect(page.locator(".t7-day figcaption")).toContainText("13:15〜15:30");
    await check(
      page,
      "設計",
      /すべて13時台の位置に出ます/,
      /毎時50分に遅らせ、14:50 に13時台の平均を出せば/,
      "さかのぼって前の数時間も計算し直し",
    );
    await term(
      page,
      "前に保存した1時間ごとの平均などを、遅れて届いた値も入れて計算した値に置き換えることを、何と呼ぶでしょう？",
      "定期集計",
      "再集計",
      "受けた時刻を付けるのも",
    );
    await finish(page, "7-3", "T7-REAGG-01", "7-4");
  });
});
