import { expect, type Page, test } from "@playwright/test";

/** Theme 5: 5-5 (diag), walked to the end. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

const STAGE = {
  reach: "1. IP で行き来できるか",
  port: "2. ポート（Modbus の受け口が開いているか）",
  unit: "3. 変換器の先の機器（ユニットID・線）",
  reply: "4. 返事の中身（例外）",
} as const;

test.describe("unit 5-5", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("finds the stage of seven scenes and the wrong procedure", async ({ page }) => {
    await page.goto("./#/u/5-5");

    // ---- 予想: version a, ping answers and 502 refuses
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(
      page.getByText("値が来ない。ping は返事あり、502 番は断られた。どこで止まった？"),
    ).toBeVisible();
    await expect(page.getByTestId("dg-predict")).toContainText("3/3 points failing — DOWN");
    await page.getByRole("button", { name: "IP で行き来できるか", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("ポート（Modbus の受け口が開いているか）です。");
    await next(page).click();

    // ---- 触る: seven scenes, one wrong pick first
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 7");
    const scene = page.getByTestId("dg-scene");
    await expect(scene).toContainText("電力量計 PM-6");
    await expect(scene).toContainText("could not connect to 192.0.2.36:502");
    await page.getByRole("button", { name: STAGE.reach, exact: true }).click();
    await expect(page.getByTestId("dg-fb")).toContainText("上から順に見直しましょう");
    await expect(page.getByTestId("task-count")).toContainText("0 / 7");
    for (const [device, stage, has] of [
      // The 用語's word is shown once here, after scene 1 (L-013, judge 5-5 F).
      ["電力量計 PM-6", STAGE.port, "ポートの段まで切り分けられました"],
      ["電力量計 PM-10", STAGE.reply, "例外 01"],
      ["電力量計 PM-22", STAGE.unit, "例外 0B"],
      ["電力量計 PM-7", STAGE.reach, "1つ目の段から確かめます"],
      ["電力量計 PM-9", STAGE.reply, "例外 02"],
      ["電力量計 PM-23", STAGE.unit, "時間切れ"],
      ["電力量計 PM-8", STAGE.port, "ファイアウォール"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(scene).toContainText(device);
      await page.getByRole("button", { name: stage, exact: true }).click();
      await expect(page.getByTestId("dg-fb")).toContainText(has);
    }
    await expect(page.getByTestId("task-count")).toContainText("7 / 7");
    await expect(page.getByTestId("dg-done")).toContainText("comm_error");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("dg-check")).toContainText("PM-5");
    await expect(page.getByText("誤っている手順はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: "この情報では決められない" }).click();
    await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。");
    await page.getByRole("button", { name: /502 番につながるかは必ず確かめます/ }).click();
    await expect(page.getByText("その手順は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /ポーリングの間隔を短くして/ }).click();
    await expect(page.locator(".wo-stmt.is-wrong .new")).toContainText("→ 502 番 → 変換器の先の機器");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // ---- 用語
    await expect(kicker(page)).toContainText("4 / 4");
    await expect(page.locator(".tp-name")).toHaveCount(0);
    await page.getByRole("button", { name: "ポーリング", exact: true }).click();
    await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "切り分け", exact: true }).click();
    await expect(page.locator(".tp-name")).toContainText("これを切り分けと呼びます。");
    // 「もう1つ」 opens the next unit, 5-6.
    await page.getByRole("button", { name: "もう1つ" }).click();
    await expect(page).toHaveURL(/#\/u\/5-6$/);

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual(["T5-DIAG-01"]);
    expect(
      log.filter((e) => e.type === "unit_completed").map((e) => [e.unit_id, e.payload.next_preview_unit]),
    ).toEqual([["5-5", "5-6"]]);
  });

  test("a reload mid-unit keeps the scenes done", async ({ page }) => {
    await page.goto("./#/u/5-5");
    await page.getByRole("button", { name: "わからない", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await next(page).click();
    await page.getByRole("button", { name: STAGE.port, exact: true }).click();
    await page.getByRole("button", { name: STAGE.reply, exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("2 / 7");
    await expect(page.getByTestId("dg-scene")).toContainText("電力量計 PM-22");
  });
});
