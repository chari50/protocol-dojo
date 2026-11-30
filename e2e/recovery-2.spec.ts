import { expect, type Page, test } from "@playwright/test";
import { atStep, makeEvents } from "./a11y/events";

/*
 * つまずきから戻る仕組み 段階2 (curriculum 0-3): after a wrong 確認 answer, the words of
 * the chosen item with a link to an earlier unit; on that unit, the band
 * 「1-9 の確認に戻る」; completing it opens 1-9 again at the 確認.
 * In 1-9's 確認, item 3 (file order) is about the device instance (taught in 1-7) and
 * item 0 about the permit (taught by 1-9 itself). The screen shuffles the statements,
 * so they are picked by their file index (data-item).
 */

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function seed(page: Page, log: unknown[]) {
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem("pd.e2e.seeded")) {
      localStorage.setItem("pd.log.v1", s);
      sessionStorage.setItem("pd.e2e.seeded", "1");
    }
  }, JSON.stringify(log));
}

const kicker = (page: Page) => page.locator(".step-kicker");
const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const band = (page: Page) => page.getByTestId("return-band");
const panel = (page: Page) => page.getByTestId("backtrack");
const item = (page: Page, i: number) => page.locator(`.wo-stmt[data-item="${i}"]`);

/** 1-9 at its 確認, a wrong answer on item 3 and the link to 1-7 followed (as the app records them). */
const wentBackTo17 = (extra: Parameters<typeof makeEvents>[0] = []) =>
  makeEvents([
    ...atStep("1-9", 3).map((e) => ({ type: e.type, unit_id: e.unit_id, payload: e.payload })),
    {
      type: "check_answer",
      unit_id: "1-9",
      payload: { answer: "statement-3", correct: false, choice_index: 3 },
    },
    {
      type: "backtrack_taken",
      unit_id: "1-9",
      payload: { from_step: "check", concept_id: "ADDR-BACDEV", to: "unit", to_unit: "1-7" },
    },
    ...extra,
  ]);

test.describe("戻る after a wrong 確認 answer", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("1-9 → 1-7 → completing 1-7 returns to 1-9's 確認", async ({ page }) => {
    await seed(page, atStep("1-9", 3));
    await page.goto("./#/u/1-9");
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(panel(page)).toHaveCount(0);

    await item(page, 3).click();
    await expect(panel(page)).toContainText("つまずきの元かもしれない言葉");
    await expect(panel(page).locator(".bt-name")).toHaveText(["デバイスインスタンス"]);
    const link = panel(page).getByRole("link", { name: "1-7 へ（約5分）" });
    await expect(link).toHaveAttribute("href", "#/u/1-7");
    await expect(panel(page).getByRole("button", { name: "このまま続ける" })).toBeVisible();
    await expect(panel(page).getByRole("link", { name: /出典で確かめる: RFC 919/ })).toHaveAttribute(
      "target",
      "_blank",
    );
    // The three choices have the same height.
    const heights = await panel(page)
      .locator(".bt-btn")
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    expect(await noHorizontalScroll(page)).toBe(true);

    // 30秒で確かめる opens the 前提カード in place.
    await panel(page).getByRole("button", { name: "30秒で確かめる" }).click();
    await expect(panel(page).locator(".primer")).toContainText("デバイスインスタンス");

    await link.click();
    await expect(page).toHaveURL(/#\/u\/1-7$/);
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(band(page)).toContainText("1-7 を終えると、1-9 の確認に戻ります。");
    await expect(band(page).getByRole("link", { name: "1-9 の確認に戻る" })).toHaveAttribute(
      "href",
      "#/u/1-9",
    );
    expect(await noHorizontalScroll(page)).toBe(true);

    const log = await events(page);
    expect(log.filter((e) => e.type === "backtrack_offered").map((e) => e.payload)).toEqual([
      { from_step: "check", concepts: ["ADDR-BACDEV"], to_unit: "1-7" },
    ]);
    expect(log.filter((e) => e.type === "backtrack_taken").map((e) => e.payload)).toEqual([
      { from_step: "check", concept_id: "ADDR-BACDEV", to: "primer" },
      { from_step: "check", concept_id: "ADDR-BACDEV", to: "unit", to_unit: "1-7" },
    ]);
    expect(log.find((e) => e.type === "unit_started" && e.unit_id === "1-7")?.payload).toEqual({
      via: "backtrack",
      return_to: { unit_id: "1-9", step: 3 },
    });

    // ---- 1-7, all four steps; the band stays on every step.
    await page.getByRole("button", { name: "機器と、その中の番号", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await next(page).click();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(band(page)).toBeVisible();
    await page.getByRole("button", { name: "次のプロトコル" }).click();
    await next(page).click();
    await expect(kicker(page)).toContainText("3 / 4");
    const stmts = page.locator(".wo-stmt");
    for (let i = 0; i < (await stmts.count()) && (await page.locator(".wo-fix").count()) === 0; i++)
      await stmts.nth(i).click();
    await next(page).click();
    await expect(kicker(page)).toContainText("4 / 4");
    await expect(band(page)).toBeVisible();
    await page.getByRole("button", { name: "アドレス", exact: true }).click();
    await expect(page.locator(".tp-added")).toBeVisible();
    // 「もう1つ」 would open 1-8; after a 「戻る」 the original unit opens instead.
    await page.getByRole("button", { name: "もう1つ" }).click();

    await expect(page).toHaveURL(/#\/u\/1-9$/);
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(band(page)).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    // The 確認 goes on where it was: the item tapped before is still shown as right.
    await expect(item(page, 3)).toHaveClass(/is-ok/);
    await item(page, 2).click();
    await expect(page.locator(".wo-fix")).toBeVisible();
    await expect(next(page)).toBeEnabled();
  });

  test("the band leads back before the unit is done; 「今日はここまで」 on the back-target unit returns too", async ({
    page,
  }) => {
    await seed(
      page,
      wentBackTo17([
        {
          type: "unit_started",
          unit_id: "1-7",
          payload: { via: "backtrack", return_to: { unit_id: "1-9", step: 3 } },
        },
        { type: "step_entered", unit_id: "1-7", payload: { step: 1 } },
        { type: "step_entered", unit_id: "1-7", payload: { step: 4 } },
        { type: "term_added", unit_id: "1-7", payload: { term_id: "T1-POINTADDR-01", mode: "chip" } },
      ]),
    );
    await page.goto("./#/u/1-7");
    await expect(kicker(page)).toContainText("4 / 4");
    await band(page).getByRole("link", { name: "1-9 の確認に戻る" }).click();
    await expect(page).toHaveURL(/#\/u\/1-9$/);
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(band(page)).toHaveCount(0);

    // Back on 1-7 the band is still there until 1-7 (or 1-9) is completed.
    await page.goto("./#/u/1-7");
    await expect(band(page)).toBeVisible();
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/u\/1-9$/);
    await expect(kicker(page)).toContainText("3 / 4");
    await page.goto("./#/u/1-7");
    await expect(band(page)).toHaveCount(0);
  });

  test("a word this unit itself teaches gets the card only; このまま続ける hides the words", async ({
    page,
  }) => {
    await seed(page, atStep("1-9", 3));
    await page.goto("./#/u/1-9");
    await item(page, 0).click();
    await expect(panel(page).locator(".bt-name")).toHaveText(["許可"]);
    await expect(panel(page).getByRole("link", { name: /へ（約5分）/ })).toHaveCount(0);
    await expect(panel(page)).not.toContainText("あとで");
    await panel(page).getByRole("button", { name: "このまま続ける" }).click();
    await expect(panel(page)).toHaveCount(0);
    // A later wrong answer offers its own word.
    await item(page, 3).click();
    await expect(panel(page).locator(".bt-name")).toHaveText(["デバイスインスタンス"]);
  });

  test("3-3: the four tables go back to 3-2", async ({ page }) => {
    await seed(page, atStep("3-3", 3));
    await page.goto("./#/u/3-3");
    await item(page, 0).click();
    await expect(panel(page).getByRole("link", { name: "3-2 へ（約5分）" })).toHaveAttribute(
      "href",
      "#/u/3-2",
    );
  });
});
