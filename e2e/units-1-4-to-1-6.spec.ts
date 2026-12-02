import { expect, type Page, test } from "@playwright/test";

/** The 入門 units 1-4 (register), 1-5 (subnet) and 1-6 (roles), walked to the end in order. */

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

/** 予想, after `intro` 「前提」 pages. The answer is not shown here: it comes after 触る. */
async function predict(page: Page, option: string, intro = 0, question?: string) {
  await expect(kicker(page)).toContainText("1 / 4");
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  for (let i = 1; i <= intro; i++) {
    await expect(kicker(page)).toContainText(`前提 ${i}/${intro}`);
    await next(page).click();
  }
  if (question) await expect(page.getByText(question)).toBeVisible();
  await expect(page.getByRole("button", { name: "わからない", exact: true })).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "たぶんで決定" }).click();
  await expect(page.locator(".dr-next-touch")).toBeVisible();
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

/** 答え合わせ on 触る, once its tasks are done. */
async function answer(page: Page, has: string) {
  await expect(page.locator(".dr-answer")).toContainText("答え合わせ");
  await expect(page.locator(".dr-answer")).toContainText(has);
}

async function check(page: Page, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText("誤っている説明はどれでしょう？")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  // A whole answer that is not the answer points at the premise written in the question.
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText("その説明は合っています。", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

/** 今日の用語: the glossary card, added as soon as it is shown (1-6 still lists its old quiz, unused). */
async function term(page: Page, word: string) {
  await expect(kicker(page)).toContainText("今日の用語");
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-word")).toContainText(word);
  await expect(page.locator(".wo-tomorrow")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

const plus = (page: Page) => page.getByRole("button", { name: "レジスタの整数を1増やす" });

test.describe("units 1-4 to 1-6", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 1-4, 1-5 and 1-6 in order", async ({ page }) => {
    await page.goto("./#/u/1-4");

    // ---- 1-4: the register and the scale (device → datasheet → gateway)
    await predict(page, "そのまま 23.5 と入れる", 1, "還気温度 23.5℃ のような小数は、レジスタにどう入れる？");
    await expect(page.getByTestId("raw")).toHaveText("230");
    await expect(page.getByTestId("formula")).toHaveText("230 × 0.1 = 23.0℃");
    // ×1 first does not count: the value has to be made at ×0.1.
    await page.getByRole("button", { name: "×1", exact: true }).click();
    await expect(page.getByTestId("reading")).toHaveText("230℃");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await page.getByRole("button", { name: "×0.1", exact: true }).click();
    for (let i = 0; i < 5; i++) {
      await expect(next(page)).toBeDisabled();
      await plus(page).click();
    }
    await expect(page.getByTestId("reading")).toHaveText("23.5℃");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await page.getByRole("button", { name: "×1", exact: true }).click();
    await expect(page.getByTestId("reading")).toHaveText("235℃");
    await expect(page.locator('.nc-list li[data-task="x1"] .tx')).toContainText("倍率は届きません");
    await page.getByRole("button", { name: "×0.01", exact: true }).click();
    await expect(page.getByTestId("formula")).toHaveText("235 × 0.01 = 2.35℃");
    await page.getByRole("button", { name: "×0.1", exact: true }).click();
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await answer(page, "整数に直して入れます。");
    // float32 is named only (4-5), never something to press here.
    await expect(page.getByRole("button", { name: /float32/ })).toHaveCount(0);
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(page, /×0.1 を掛けて 23.5℃/, /一緒に送ってくる/, "通信では送られてきません");
    await term(page, "レジスタ");
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-5: the subnet and the broadcast
    await expect(page).toHaveURL(/#\/u\/1-5$/);
    await predict(page, "24台", 2, "192.0.2.0/24 のサブネットに、機器は最大何台置けるでしょう？");
    await expect(page.getByTestId("net")).toHaveText("192.0.2.0/24");
    await page.locator(".sn-send").click();
    await expect(page.getByTestId("sn-fb")).toContainText("5台のうち 5台が受け取りました");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "/26", exact: true }).click();
    await expect(page.getByTestId("bcast")).toHaveText("192.0.2.63");
    await expect(page.getByTestId("hosts")).toHaveText("62台");
    await expect(page.getByTestId("sn-fb")).toHaveText("");
    await page.locator(".sn-send").click();
    await expect(page.getByTestId("sn-fb")).toContainText("5台のうち 2台が受け取りました");
    await expect(page.locator(".nc-net svg")).toHaveAttribute(
      "aria-label",
      /192\.0\.2\.200 は信号が着いても受け取りません/,
    );
    await expect(page.getByTestId("sent-count")).toContainText("2 / 2");
    await answer(page, "最大 254台です。");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      /放送の宛先は、192\.0\.2\.63/,
      /192\.0\.2\.200 の機器も自分あてとして受け取ります/,
      "自分あてではないとして捨てます",
    );
    await term(page, "サブネット");
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-6: who speaks first, and what carries it
    await expect(page).toHaveURL(/#\/u\/1-6$/);
    await expect(
      page.getByText("Modbus-TCP で電力量計の値を読むとき、先に話しかけるのはどちら？"),
    ).toBeVisible();
    await predict(page, "ゲートウェイ");
    await expect(page.getByTestId("ro-card")).toContainText("Modbus-TCP で電力量計の値を読む");
    await page.getByRole("button", { name: "電力量計", exact: true }).click();
    await expect(page.getByTestId("ro-fb")).toContainText("待っている側です");
    await page.getByRole("button", { name: "ゲートウェイ", exact: true }).click();
    await expect(page.getByTestId("ro-fb")).toContainText("master・slave");
    await page.getByRole("button", { name: "TCP", exact: true }).click();
    await expect(page.locator('.nc-list li[data-port="modbus"] .tx')).toContainText("TCP 502");
    for (const [scene, who, carry, has] of [
      ["SNMP の Get", "ゲートウェイ", "UDP", "ゲートウェイのアプリが決めます"],
      ["SNMP の Trap", "UPS", "UDP", "送りっぱなし"],
      ["BACnet/IP", "ゲートウェイ", "UDP", "UDP で運びます"],
      ["OPC UA", "ゲートウェイ", "TCP", "TCP で接続を作って"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("ro-card")).toContainText(scene);
      await page.getByRole("button", { name: who, exact: true }).click();
      await expect(page.getByTestId("ro-fb")).toContainText("そうです。");
      await page.getByRole("button", { name: carry, exact: true }).click();
      await expect(page.getByTestId("ro-fb")).toContainText(has);
    }
    await expect(page.locator(".pr-done")).toBeVisible();
    // The name the 用語 step asks for is given here (L-013).
    await expect(page.locator(".pr-done")).toContainText("TCP");
    await expect(page.locator('.nc-list li[data-port="snmptrap"] .tx')).toContainText(
      "ゲートウェイの側の受け口",
    );
    await expect(page.getByTestId("sort-count")).toContainText("5 / 5");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      /ゲートウェイが Get を送り/,
      /UDP が同じ Get を送り直します/,
      "Get を送ったゲートウェイのアプリ",
    );
    await term(page, "TCP と UDP");
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    const terms = log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id);
    expect(terms).toEqual(["T1-REGISTER-01", "T1-SUBNET-01", "T1-TCPUDP-01"]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([
      ["1-4", "1-5"],
      ["1-5", "1-6"],
      ["1-6", "1-7"],
    ]);
    // New units are stored in the current numbering (content_ver 3), never read as old ids.
    for (const e of log.filter((x) => x.unit_id && ["1-4", "1-5", "1-6"].includes(x.unit_id)))
      expect(e.content_ver ?? 0, e.type).toBeGreaterThanOrEqual(3);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(3);
  });

  test("a reload mid-unit keeps the register", async ({ page }) => {
    await page.goto("./#/u/1-4");
    await predict(page, "わからない", 1);
    await plus(page).click();
    await plus(page).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("raw")).toHaveText("232");
  });
});
