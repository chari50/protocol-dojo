import { expect, type Page, test } from "@playwright/test";

/** Theme 3: 3-1 (pointrow) and 3-4 (serial), walked to the end. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

const ROLE = {
  device: "読みに行く相手",
  place: "相手の中で読む場所",
  label: "読む先は変えない添え書き",
} as const;

test.describe("unit 3-1", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("sorts the list's cells into points.csv and json_v1, and finds the blank address", async ({
    page,
  }) => {
    await page.goto("./#/u/3-1");

    // ---- 予想: version a asks about the point name (it is not sent)
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(
      page.getByText("この行の点名称「AHU-1 還気温度」は、クラウドへ送る1件に入る？"),
    ).toBeVisible();
    await expect(page.getByTestId("pl-predict")).toContainText("AHU-1 還気温度");
    await expect(page.getByTestId("pl-predict")).not.toContainText("0始まり");
    await page.getByRole("button", { name: "入る", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("入りません。");
    await expect(page.locator(".wo-reveal")).toContainText("tag_name");
    await next(page).click();

    // ---- 触る: eight cells, one wrong pick first
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 8");
    await expect(page.getByTestId("pl-json")).toContainText('"tag_name": "AHU-1.RA-T"');
    await expect(page.getByTestId("pl-json")).not.toContainText("point_name");
    const card = page.getByTestId("pl-card");
    await expect(card).toContainText("点名称「AHU-1 還気温度」");
    await page.getByRole("button", { name: ROLE.device, exact: true }).click();
    await expect(page.getByTestId("pl-fb")).toContainText("もう一度選びましょう");
    for (const [cell, role, has] of [
      ["点名称「AHU-1 還気温度」", ROLE.label, "どの点を読むかは変えません"],
      ["機器「1201」", ROLE.device, "BACnet の機器番号"],
      ["種別「analog-input」", ROLE.place, "analogInput"],
      ["アドレス「3」", ROLE.place, "インスタンス番号"],
      ["単位「℃」", ROLE.label, "unit に入ります"],
      ["種別「入力レジスタ」", ROLE.place, "modbus.register_kind"],
      ["機器「PM-31」", ROLE.device, "gateway.yaml"],
      ["アドレス「0」", ROLE.place, "uint16 として読みます"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(card).toContainText(cell);
      await page.getByRole("button", { name: role, exact: true }).click();
      await expect(page.getByTestId("pl-fb")).toContainText(has);
    }
    await expect(page.getByTestId("task-count")).toContainText("8 / 8");
    await expect(page.getByTestId("pl-done")).toContainText("読む先は変えない添え書きでした");
    await expect(page.getByTestId("pl-csv").locator(".hot")).toHaveCount(3);
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("pl-check")).toContainText("PM-31 有効電力");
    await expect(page.getByText("誤っている設定はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: "この情報では決められない" }).click();
    await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
    await page.getByRole("button", { name: /register_kind 列は input_register/ }).click();
    await expect(page.getByText("その設定は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /address 列は空にし/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("一覧のアドレス 0");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await expect(kicker(page)).toContainText("4 / 4");
    await expect(page.locator(".tp-name")).toHaveCount(0);
    await page.getByRole("button", { name: "レジスタ表", exact: true }).click();
    await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "ポイントリスト", exact: true }).click();
    await expect(page.locator(".tp-name")).toContainText("これをポイントリスト（point list）と呼びます。");
    await page.getByRole("button", { name: "もう1つ" }).click();
    await expect(page).toHaveURL(/#\/u\/3-2$/);

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T3-POINTLIST-01",
    ]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["3-1", "3-2"]]);
  });

  test("a reload mid-unit keeps the cells sorted", async ({ page }) => {
    await page.goto("./#/u/3-1");
    await page.getByRole("button", { name: "わからない", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await next(page).click();
    await page.getByRole("button", { name: ROLE.label, exact: true }).click();
    await page.getByRole("button", { name: ROLE.device, exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("2 / 8");
    await expect(page.getByTestId("pl-card")).toContainText("種別「analog-input」");
  });
});

test.describe("unit 3-4", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("reads three meters behind one converter by unit identifier", async ({ page }) => {
    await page.goto("./#/u/3-4");

    // ---- 予想: version a, three meters behind CV-1
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("電力量計3台を読む。宛先の IP アドレスは何通り？")).toBeVisible();
    await expect(page.getByTestId("sl-predict")).toContainText("変換器 CV-1");
    await expect(page.getByTestId("sl-predict")).not.toContainText("192.0.2.50");
    await expect(page.getByTestId("sl-predict")).not.toContainText("局番");
    await page.getByRole("button", { name: "3通り", exact: true }).click();
    await page.getByRole("button", { name: "確信ありで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("1通りです。");
    await next(page).click();

    // ---- 触る
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 4");
    const read = page.getByRole("button", { name: "読む", exact: true });
    const up = page.getByRole("button", { name: "ユニットIDを1つ上げる" });
    await read.click();
    await expect(page.getByTestId("sl-io")).toContainText("ユニットID 1");
    await expect(page.getByTestId("sl-io")).toContainText("PM-21 から: 有効電力 15.2 kW");
    await expect(page.getByTestId("sl-fb")).toContainText(
      "ユニットID 1 の要求に、局番 1 の PM-21 が答えました",
    );
    await up.click();
    await up.click();
    await expect(page.getByTestId("sl-unit")).toContainText("ユニットID 3");
    await read.click();
    await expect(page.getByTestId("sl-io")).toContainText("PM-23 から");
    await up.click();
    await read.click();
    await expect(page.getByTestId("sl-io")).toContainText("CV-1 から: 例外 0B");
    await expect(page.getByTestId("sl-fb")).toContainText("局番 4 の機器はいません");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "3台を順に読む" }).click();
    await expect(page.getByTestId("sl-fb")).toContainText("この製品も同じ変換器の先の機器には1つずつ");
    await page.getByRole("button", { name: "PM-22 の電源を切る" }).click();
    await page.getByRole("button", { name: "3台を順に読む" }).click();
    await expect(page.getByTestId("sl-round")).toContainText("遅れて読む");
    await expect(page.getByTestId("sl-fb")).toContainText("少なくとも 18 秒");
    await expect(page.getByTestId("task-count")).toContainText("4 / 4");
    await expect(page.getByTestId("sl-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("sl-check")).toContainText("PM-22");
    await expect(page.getByText("誤っている説明はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: "誤りはない" }).click();
    await page.getByRole("button", { name: /host と port が同じで unit_id が違う/ }).click();
    await expect(page.getByText("その説明は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /unit_id も PM-21 と同じ 1/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("局番と同じ 2");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await expect(kicker(page)).toContainText("4 / 4");
    await page.getByRole("button", { name: "ポート番号", exact: true }).click();
    await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "ユニットID", exact: true }).click();
    await expect(page.locator(".tp-name")).toContainText("これをユニットID（unit identifier）と呼びます。");
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T3-UNITID-01",
    ]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["3-4", "3-5"]]);
  });
});
