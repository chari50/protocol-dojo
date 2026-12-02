import { expect, type Page, test } from "@playwright/test";

/** Theme 5: 5-1 (quality) and 5-2 (timestamps), walked to the end in order. */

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

async function term(page: Page, question: string, name: string, wrongWord: string, word: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
  expect(await noHorizontalScroll(page)).toBe(true);
}

test.describe("units 5-1 and 5-2", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 5-1 and 5-2 in order", async ({ page }) => {
    await page.goto("./#/u/5-1");

    // ---- 5-1: cut the line, then send null with a quality
    await expect(
      page.getByText("前回の値で埋める作り。制御盤との通信が4分切れたらクラウドで気づける？"),
    ).toBeVisible();
    await predict(page, "線が途切れて気づける", "気づけません。");
    const json = page.getByTestId("last-item");
    await expect(json).toContainText('"value": 7.6');
    await expect(json).not.toContainText("quality");
    // A reminder of 1-8's JSON for newcomers.
    await expect(page.getByTestId("json-recall")).toContainText("1-8 で組んだ送るデータ");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    // Adding the quality first does not count: the tasks go in order.
    await page.getByRole("button", { name: "品質を付ける", exact: true }).click();
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await page.getByRole("button", { name: "前回の値で埋める", exact: true }).click();
    await page.getByRole("button", { name: "制御盤との通信を切る", exact: true }).click();
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(json).toContainText('"value": 7.4');
    await expect(json).not.toContainText("quality");
    await expect(page.locator('.nc-list li[data-task="comm_fill"] .tx')).toContainText(
      "4 回とも、前回の 7.4℃",
    );
    await page.getByRole("button", { name: "品質を付ける", exact: true }).click();
    await expect(json).toContainText('"value": null');
    await expect(json).toContainText('"quality": "comm_error"');
    await expect(page.getByTestId("graph").locator("svg")).toHaveAttribute(
      "aria-label",
      /値なし（comm_error）/,
    );
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "センサーの配線を切る", exact: true }).click();
    await expect(json).toContainText('"quality": "bad"');
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    // The name the 用語 step asks for is given here (L-013).
    await expect(page.locator(".qv-done")).toContainText("品質（quality）");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(page, "設計", /必ず読みに行った時刻/, /前回の値を入れて quality を付けずに/, "value を null");
    await term(
      page,
      "値と一緒に送る、その値を使ってよいか（読めたか・読めなかったか）を表す印を、何と呼ぶでしょう？",
      "これを品質（quality）と呼びます。",
      "単位",
      "品質（quality）",
    );
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 5-2: the outbox wait moves only received_ts; which protocols bring a time
    await expect(page).toHaveURL(/#\/u\/5-2$/);
    await expect(
      page.getByText("outbox で60分待った値。クラウドが受けたのは、読んだ何分あと？"),
    ).toBeVisible();
    await predict(page, "ほぼ同じ（数秒）", "約60分あとです。");
    const row = (k: string) => page.locator(`[data-ts="${k}"]`);
    await expect(row("source_ts")).toContainText("10:04:30");
    await expect(row("gateway_ts")).toContainText("10:05:00");
    await expect(row("received_ts")).toContainText("10:05:02");
    await expect(page.locator(".pr-pick")).toHaveCount(0);
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "待った時間を増やす" }).click();
    await expect(page.getByTestId("wait")).toHaveText("60分");
    await expect(row("received_ts")).toContainText("11:05:02");
    await expect(row("received_ts")).toContainText("1時間0分2秒");
    await expect(row("gateway_ts")).toContainText("10:05:00");
    await expect(page.locator('.nc-list li[data-task="wait"] .tx')).toContainText("1時間0分2秒 あと");
    for (const [proto, wrong, right, has] of [
      ["OPC UA の Read", "時刻は来ない", "日時が来る", "SourceTimestamp"],
      ["SNMP の Trap", "日時が来る", "起動からの時間が来る", "sysUpTime.0"],
      ["保持レジスタを読む機能コード 03", "日時が来る", "時刻は来ない", "時刻の欄はありません"],
      ["SNMP の Get", "起動からの時間が来る", "時刻は来ない", "Response"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("ts-card")).toContainText(proto);
      await page.getByRole("button", { name: wrong, exact: true }).click();
      await expect(page.getByTestId("ts-fb")).toContainText("もう一度選びましょう");
      await page.getByRole("button", { name: right, exact: true }).click();
      await expect(page.getByTestId("ts-fb")).toContainText(has);
    }
    await expect(page.locator(".pr-done")).toContainText("gateway_ts");
    await expect(page.getByTestId("task-count")).toContainText("5 / 5");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await expect(page.locator(".ts-check")).toContainText("11:05:02");
    await check(
      page,
      "説明",
      /SourceTimestamp は、source_ts/,
      /その値の時刻として DB/,
      "クラウドが受けた時刻",
    );
    await term(
      page,
      "機器が値に付けた時刻と、ゲートウェイが読んだ時刻。送るデータでは、この2つの時刻を何という名前で書くでしょう？",
      "これを source_ts・gateway_ts と呼びます。",
      "received_ts",
      "source_ts・gateway_ts",
    );
    // 「もう1つ」 opens 5-3 (walked in units-2-4-5-3.spec.ts); the record is checked from home.
    await page.getByRole("button", { name: "もう1つ" }).click();
    await expect(page).toHaveURL(/#\/u\/5-3$/);
    await page.goto("./#/");

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T5-QUALITY-01",
      "T5-TIMESTAMPS-01",
    ]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([
      ["5-1", "5-2"],
      ["5-2", "5-3"],
    ]);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(2);

    // The map shows theme 5 with only its built units (5-6 and 5-8 are not built yet).
    await expect(page.locator(".map-units[aria-label^='テーマ5'] .u-no")).toHaveText([
      "5-1",
      "5-2",
      "5-3",
      "5-4",
      "5-5",
      "5-7",
    ]);
  });

  test("a reload mid-unit keeps the switches", async ({ page }) => {
    await page.goto("./#/u/5-1");
    await predict(page, "わからない", "気づけません。");
    await page.getByRole("button", { name: "制御盤との通信を切る", exact: true }).click();
    await page.getByRole("button", { name: "品質を付ける", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("2 / 3");
    await expect(page.getByTestId("last-item")).toContainText("comm_error");
  });
});
