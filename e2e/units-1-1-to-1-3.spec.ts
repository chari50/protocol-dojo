import { expect, type Page, test } from "@playwright/test";

/** The 入門 units 1-1 (path), 1-2 (protocols) and 1-3 (bits), walked to the end in order. */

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

async function check(page: Page, noun: string, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText(`誤っている${noun}はどれでしょう？`)).toBeVisible();
  await expect(page.getByRole("button", { name: "この情報では決められない" })).toBeVisible();
  await expect(next(page)).toBeDisabled();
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
  // The name is not shown before the pick (L-001).
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(name);
  await expect(page.locator(".wo-tomorrow")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

test.describe("units 1-1 to 1-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 1-1, 1-2 and 1-3 in order from empty storage", async ({ page }) => {
    await page.goto("./#/u/1-1");

    // ---- 1-1: the path, 4 points and 3 segments
    await expect(page.locator(".p1-svg")).toHaveAttribute("aria-label", /①センサー・②制御盤・③ゲートウェイ/);
    await predict(page, "③ゲートウェイ", "③ゲートウェイです。");
    await expect(next(page)).toBeDisabled();
    for (const [btn, has] of [
      ["区間A", "電線で制御盤"],
      ["区間B", "許可を取ってから"],
      ["区間C", "本物のクラウドかを確かめ"],
      ["outbox", "上限があり"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await page.getByRole("button", { name: new RegExp(`^${btn}`) }).click();
      await expect(page.locator(".nc-list li.now .tx")).toContainText(has);
    }
    await expect(page.locator(".p1-seg.seen")).toHaveCount(3);
    await expect(page.locator(".p1-outbox.seen")).toHaveCount(1);
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(page, "設計", /電線で制御盤へ伝え/, /送れなかった値は捨てて/, "outbox");
    await term(
      page,
      "現場の機器から値を読み、クラウドが受け取れる形に直して送る機器を、何と呼ぶでしょう？",
      "これをゲートウェイと呼びます。",
      "制御盤",
      "ゲートウェイ",
    );
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-2: match five device cards to their protocol
    await expect(page).toHaveURL(/#\/u\/1-2$/);
    await expect(page.getByText("電力量計の値を読むとき、よく使われることばは？")).toBeVisible();
    await predict(page, "Modbus", "Modbus です。");
    await expect(page.getByTestId("pr-card")).toContainText("空調の制御盤");
    await page.getByRole("button", { name: "SNMP", exact: true }).click();
    await expect(page.getByTestId("pr-fb")).toContainText("多くありません");
    await expect(page.getByTestId("pr-card")).toContainText("空調の制御盤");
    for (const [card, pick] of [
      ["空調の制御盤", "BACnet"],
      ["電力量計", "Modbus"],
      ["工場の装置の PLC", "Modbus"],
      ["UPS", "SNMP"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("pr-card")).toContainText(card);
      await page.getByRole("button", { name: pick, exact: true }).click();
      await expect(page.getByTestId("pr-fb")).toContainText("そうです。");
    }
    await expect(page.getByTestId("pr-card")).toContainText("メーカー独自の盤");
    await page.getByRole("button", { name: "BACnet", exact: true }).click();
    await expect(page.getByTestId("pr-fb")).toContainText("ではそのまま読めません");
    await page.getByRole("button", { name: "どれでもない（変換器が要る）", exact: true }).click();
    await expect(page.locator(".pr-done")).toBeVisible();
    // The name used by the 用語 step is given here, so the 用語 is recall, not elimination.
    await expect(page.locator(".pr-done")).toContainText("正式にはプロトコルと言います");
    await expect(page.locator('.nc-list li[data-proto="modbus"] .tx')).toContainText(
      "作ったところ: Modicon 社",
    );
    await expect(page.getByTestId("match-count")).toContainText("5 / 5");
    await expect(page.locator('.nc-list li[data-proto="bacnet"] .tx')).toContainText("ASHRAE");
    // OPC UA is only an also-accepted answer here, so it must still be explained once all cards are matched.
    await expect(page.locator('.nc-list li[data-proto="opcua"] .tx')).toContainText("決めたところ:");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      "説明",
      /空調の制御盤は、BACnet/,
      /中央監視の画面に出ている機器なら/,
      "機器ごとにことばが違う",
    );
    await term(
      page,
      "BACnet や Modbus のような、機器どうしが値をやり取りするための決まりごとを、何と呼ぶでしょう？",
      "プロトコルと呼びます。",
      "中央監視",
      "プロトコル",
    );
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-3: bits, bytes and hex
    await expect(page).toHaveURL(/#\/u\/1-3$/);
    await expect(page.getByText("スイッチ（ビット）8個を全部オンにすると、10進数でいくつ？")).toBeVisible();
    await predict(page, "255", "255 です。");
    await expect(page.getByTestId("dec")).toHaveText("0");
    await expect(page.getByTestId("hex")).toHaveText("00 00");
    // The upper byte shows its weights too (32768 … 256), and both bytes say which is upper.
    await expect(page.locator(".bt-byte").first()).toContainText("前のバイト（上位）");
    await expect(page.locator(".bt-byte").first().locator(".bt-sw .w").last()).toHaveText("256");
    await expect(page.locator(".bt-byte").first().locator(".bt-sw .w").first()).toHaveText("32768");
    // Target 1: 00 FF — the 8 switches of the second byte.
    for (let i = 1; i <= 8; i++) {
      await expect(next(page)).toBeDisabled();
      await page.getByRole("button", { name: new RegExp(`^後ろのバイトの左から${i}番目のビット`) }).click();
    }
    await expect(page.getByTestId("dec")).toHaveText("255");
    await expect(page.getByTestId("hex")).toHaveText("00 FF");
    await expect(page.getByTestId("target-count")).toContainText("1 / 2");
    // Target 2: 01 00.
    await page.getByRole("button", { name: "全部 0 に戻す" }).click();
    await expect(page.getByTestId("dec")).toHaveText("0");
    await page.getByRole("button", { name: /^前のバイトの左から8番目のビット/ }).click();
    await expect(page.getByTestId("dec")).toHaveText("256");
    await expect(page.getByTestId("hex")).toHaveText("01 00");
    await expect(page.getByTestId("target-count")).toContainText("2 / 2");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(page, "説明", /16文字で数を書きます/, /65280 です/, "255");
    await term(
      page,
      "0〜9 と A〜F の16文字で数を書く書き方（1バイトはちょうど2文字）を、何と呼ぶでしょう？",
      "これを16進数と呼びます。",
      "10進数",
      "16進数",
    );
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    const terms = log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id);
    expect(terms).toEqual(["T1-GATEWAY-01", "T1-PROTOCOL-01", "T1-HEX-01"]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([
      ["1-1", "1-2"],
      ["1-2", "1-3"],
      ["1-3", "1-4"],
    ]);
    // New units are stored in the new numbering.
    for (const e of log.filter((x) => x.unit_id && ["1-1", "1-2", "1-3"].includes(x.unit_id)))
      expect(e.content_ver ?? 0, e.type).toBeGreaterThanOrEqual(2);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(3);
  });

  test("a reload mid-unit keeps what was looked at and the switches", async ({ page }) => {
    await page.goto("./#/u/1-1");
    await predict(page, "わからない", "③ゲートウェイです。");
    await page.getByRole("button", { name: /^区間B/ }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.locator(".p1-seg.seen")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^区間B/ })).toHaveAttribute("aria-pressed", "true");

    await page.goto("./#/u/1-3");
    await predict(page, "わからない", "255 です。");
    await page.getByRole("button", { name: /^後ろのバイトの左から8番目のビット/ }).click();
    await page.getByRole("button", { name: /^前のバイトの左から1番目のビット/ }).click();
    await page.reload();
    await expect(page.getByTestId("dec")).toHaveText("32769");
    await expect(page.getByTestId("hex")).toHaveText("80 01");
  });
});
