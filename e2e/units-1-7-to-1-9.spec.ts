import { expect, type Page, test } from "@playwright/test";

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function predict(page: Page, option: string) {
  await expect(kicker(page)).toContainText("1 / 4");
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "たぶんで決定" }).click();
  await expect(page.locator(".wo-reveal")).toBeVisible();
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

async function check(page: Page, noun: string, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText(`誤っている${noun}はどれでしょう？`)).toBeVisible();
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

async function term(page: Page, wrongWord: string, word: string) {
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".wo-tomorrow")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

test.describe("units 1-7 to 1-9", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("goes through 1-7, 1-8 and 1-9 in order from empty storage", async ({ page }) => {
    await page.goto("./#/u/1-7");

    // ---- 1-7: compare Modbus and BACnet (OPC UA and SNMP come in 3-7 and 3-8)
    await predict(page, "機器と、その中の番号");
    await expect(next(page)).toBeDisabled();
    await expect(page.getByTestId("lcd-address")).toHaveText("40101");
    await expect(page.getByText("＋ を押して、BACnet と比べましょう。")).toBeVisible();
    await expect(
      page.getByText("OPC UA と SNMP の指し方は、3-7・3-8 で学びます。", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "次のプロトコル" }).click();
    await expect(page.getByTestId("lcd-address")).toHaveText("1201 / analog-input,3");
    await expect(page.locator(".ad-card.now .ad-card-h b")).toHaveText("BACnet");
    await expect(page.locator(".ad-card.now")).toContainText("デバイスインスタンス 1201");
    await expect(page.locator(".ad-card")).toHaveCount(2);
    // Stacked compare at 320px: no horizontal scroll, one diff line between the cards.
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(page.locator(".ad-diff")).toHaveCount(1);
    await expect(page.locator(".wo-tried-h")).toContainText("2 / 2");
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      "説明",
      /保持レジスタの番号で指定します/,
      /どの機器の点かも決まります/,
      "デバイスインスタンス（機器の番号）",
    );
    await term(page, "表示名", "アドレス");
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-8: build the payload
    await expect(page).toHaveURL(/#\/u\/1-8$/);
    await expect(page.getByText("クラウドに「23.5」とだけ届きました。", { exact: false })).toBeVisible();
    await predict(page, "どの点か・単位・いつの値か");
    await expect(page.getByTestId("field-count")).toContainText("1");
    await expect(page.locator('.dr-know li[data-field="gateway_ts"]')).toContainText("わからない");
    await expect(page.getByTestId("product-json")).toHaveCount(0);
    for (let i = 0; i < 3; i++) {
      await expect(next(page)).toBeDisabled();
      await page.getByRole("button", { name: "項目を足す" }).click();
    }
    await expect(page.getByTestId("payload")).toContainText('"gateway_ts": "2026-11-30T13:05:00+09:00"');
    await expect(page.getByTestId("payload")).not.toContainText('"ts"');
    await expect(page.getByTestId("route-path").locator(".rp-seg.is-open")).toHaveCount(2);
    await expect(page.getByTestId("product-json")).toContainText('"tag_name": "AHU-1.RA-T"');
    await expect(page.getByTestId("product-json")).toContainText('"timestamp": "2026-11-30T13:05:00+09:00"');
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    // A whole answer that is not the answer here.
    await page.getByRole("button", { name: "誤りはない" }).click();
    await expect(page.getByText("誤っている設定が1つあります。", { exact: false })).toBeVisible();
    await check(
      page,
      "設定",
      /point_id には/,
      /クラウドがデータを受け取った時刻/,
      "2026-11-30T13:05:00+09:00",
    );
    await term(page, "アドレス", "クラウドへ送るデータの形");
    // The guided first 「AIに渡す」.
    await expect(page.getByText("はじめての「AIに渡す」")).toBeVisible();
    await page.getByRole("button", { name: "書き出してみる" }).click();
    await expect(page.getByText("AIに渡す範囲")).toBeVisible();
    await expect(page.getByTestId("export-preview")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "もう1つ" }).click();

    // ---- 1-9: three checks before joining the site network (3 minutes)
    await expect(page).toHaveURL(/#\/u\/1-9$/);
    await predict(page, "減らない");
    for (let i = 0; i < 3; i++) {
      await expect(next(page)).toBeDisabled();
      await page.getByRole("button", { name: "次を確かめる" }).click();
    }
    await expect(page.getByTestId("check-count")).toContainText("3");
    await expect(page.locator('.nc-list li[data-check="broadcast"]')).toContainText("返事をする機器の数");
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      "手順",
      /つなぐ日時と読む点について許可/,
      /範囲を決めずに Who-Is を数分ごとに送り/,
      "試運転",
    );
    await term(page, "アドレス", "読み取り専用");
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    const terms = log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id);
    expect(terms).toEqual(["T1-POINTADDR-01", "T1-PAYLOAD-01", "T8-SITE-01"]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([
      ["1-7", "1-8"],
      ["1-8", "1-9"],
      ["1-9", "2-1"],
    ]);
    // Theme-1 events are stored in the current numbering (content_ver 3).
    expect(
      log
        .filter((e) => e.unit_id?.startsWith("1-"))
        .every((e) => (e as { content_ver?: number }).content_ver === 3),
    ).toBe(true);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(3);
  });

  test("a reload mid-unit resumes the knob position", async ({ page }) => {
    await page.goto("./#/u/1-7");
    await predict(page, "機器と、その中の番号");
    await page.getByRole("button", { name: "前のプロトコル" }).click();
    await expect(page.getByTestId("lcd-address")).toHaveText("1201 / analog-input,3");
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("lcd-address")).toHaveText("1201 / analog-input,3");
    await expect(page.locator(".wo-tried-h")).toContainText("2 / 2");
  });

  test("1-9 can step the checks back and the glossary chip is the fly target", async ({ page }) => {
    await page.goto("./#/u/1-9");
    await expect(page.locator("[data-glossary-target]")).toBeVisible();
    await expect(page.locator(".unitbar [data-glossary-target]")).toHaveAttribute("href", "#/glossary");
    await predict(page, "わからない");
    await page.getByRole("button", { name: "次を確かめる" }).click();
    await page.getByRole("button", { name: "1つ戻す" }).click();
    await expect(page.getByTestId("check-count")).toContainText("0");
    await page.getByRole("button", { name: "1つ戻す" }).click();
    await expect(page.getByTestId("check-count")).toContainText("0");
    await expect(next(page)).toBeDisabled();
  });
});
