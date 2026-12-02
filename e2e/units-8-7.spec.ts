import { expect, type Page, test } from "@playwright/test";

/** Unit 8-7 (audit), walked to the end. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");
const markLine = (page: Page, text: string) =>
  page.getByRole("group", { name: "怪しい設定に印を付ける" }).getByRole("button", { name: text });

/** CI's fonts wrap differently from a local run; keep this much room above the drawer (L-403). */
const SLACK = 24;

async function fitsAboveDrawer(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  const sheet = await page.locator(".sheet").first().boundingBox();
  const bar = await page.locator(".unitbar").first().boundingBox();
  expect(box && sheet && bar).toBeTruthy();
  if (box && sheet && bar) {
    expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 2);
    expect(box.y + box.height).toBeLessThanOrEqual(sheet.y - SLACK);
  }
  // Every row stays on one line (a wrap is what pushed #59's figure out on CI).
  const wrapped = await page
    .getByTestId(testId)
    .locator("li, figcaption")
    .evaluateAll((els) =>
      els
        .filter(
          (el) =>
            el.getBoundingClientRect().height > Number.parseFloat(getComputedStyle(el).lineHeight) * 1.6,
        )
        .map((el) => el.textContent),
    );
  expect(wrapped).toEqual([]);
}

test.describe("unit 8-7", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("8-7: errors counted, AHU-5's design checked part by part, then PM-4's corrected design", async ({
    page,
  }) => {
    await page.goto("./#/u/8-7");
    await expect(kicker(page)).toContainText("1 / 4");
    await expect(page.getByText("資料と比べて、AIの案の誤りはいくつ？")).toBeVisible();
    await expect(page.getByTestId("au-predict")).toContainText("保持レジスタ 40031");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "誤りはない", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".wo-reveal")).toContainText("1つです。");
    await expect(page.locator(".wo-reveal")).toContainText("0から数えて 30");
    await next(page).click();

    // 触る: part 1, one error caught and one missed.
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("task-count")).toContainText("0 / 3");
    await expect(next(page)).toBeDisabled();
    await expect(page.getByTestId("au-part")).toContainText("段1 / 3");
    // Before 「この段を確かめる」, the part's error count is nowhere on the screen (L-393).
    await expect(page.getByTestId("au-fb")).toHaveText("");
    await expect(page.getByText(/この段の誤り/)).toHaveCount(0);
    await markLine(page, "給気温度（30012）は、register_kind 列を").click();
    await expect(markLine(page, "給気温度（30012）は、register_kind 列を")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "この段を確かめる" }).click();
    await expect(page.getByTestId("au-fb")).toHaveText("この段の誤り 2つ・印を付けて見つけた誤り 1つ");
    // The pressed button is gone; the focus is on the part's heading, not on the page.
    await expect(page.locator("#au-part-h")).toBeFocused();
    await expect(page.locator('[data-result="missed"]')).toContainText("address 列は0から数えるので 11 です");
    await expect(page.locator('[data-result="caught"]')).toContainText("見直す単元: 3-2");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await page.getByRole("button", { name: "次の段へ" }).click();

    // Part 2: its one error caught; part 1's count said nothing about it.
    await expect(page.getByTestId("au-part")).toContainText("段2 / 3");
    await expect(page.getByText(/この段の誤り/)).toHaveCount(0);
    await markLine(page, "Modbus の応答には時刻の欄がない").click();
    await page.getByRole("button", { name: "この段を確かめる" }).click();
    await expect(page.getByTestId("au-fb")).toHaveText("この段の誤り 1つ・印を付けて見つけた誤り 1つ");
    await expect(page.getByTestId("au-part")).toContainText("Modbus の応答に時刻の欄がないのは本当です。");
    await page.getByRole("button", { name: "次の段へ" }).click();

    // Part 3: a right setting marked too; going back shows part 2 again.
    await markLine(page, "読む間隔は").click();
    await page.getByRole("button", { name: "この段を確かめる" }).click();
    await expect(page.locator('[data-result="extra"]')).toContainText("合っています");
    await expect(page.getByTestId("au-fb")).toHaveText("この段の誤り 3つ・印を付けて見つけた誤り 0つ");
    await expect(page.locator('[data-result="missed"]').last()).toContainText("verify_tls は既定で true");
    await page.getByRole("button", { name: "前の段を見る" }).click();
    await expect(page.getByTestId("au-part")).toContainText("段2 / 3");
    await expect(page.getByTestId("task-count")).toContainText("3 / 3");
    await expect(page.getByTestId("au-done")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // 確認
    await expect(kicker(page)).toContainText("3 / 4");
    await expect(page.getByTestId("au-check")).toContainText("×0.01");
    await expect(page.getByText("誤っている設計はどれでしょう？")).toBeVisible();
    await page.getByRole("button", { name: "この情報では決められない" }).click();
    await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
    await page.getByRole("button", { name: /遮断器の状態（10003）は/ }).click();
    await expect(page.getByText("その設計は合っています。", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /scale 列を 100 にします/ }).click();
    await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
    await expect(page.locator(".wo-stmt.is-wrong .new").first()).toContainText("0.01");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // 用語: no new word; the six cards look back on earlier units.
    await expect(kicker(page)).toContainText("4 / 4");
    await expect(page.locator(".tp-chips")).toHaveCount(0);
    await expect(page.getByTestId("review-count")).toHaveText("0 / 6");
    await expect(page.getByRole("button", { name: "今日はここまで" })).toHaveCount(0);
    await page.getByRole("button", { name: /思い出してから開く.*（資料の番号の直し方）/ }).click();
    await expect(page.locator('[data-review="3-3"]')).toContainText("要求のアドレス");
    await expect(page.locator('[data-review="3-3"] .au-word')).toBeFocused();
    while ((await page.locator(".au-open").count()) > 0) await page.locator(".au-open").first().click();
    await expect(page.getByTestId("review-count")).toHaveText("6 / 6");
    await expect(page.locator(".sf-product")).toContainText("register_kind 列から読む機能コード");
    await expect(page.locator(".wo-tomorrow")).toContainText("組はいくつ");
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);
    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added")).toEqual([]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([["8-7", "8-8"]]);
    expect(log.filter((e) => e.payload?.action === "next_preview")).toHaveLength(1);
  });

  test("8-7: a reload keeps the marks and the checked parts", async ({ page }) => {
    await page.goto("./#/u/8-7");
    await page.getByRole("button", { name: "わからない", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await next(page).click();
    await page.getByRole("button", { name: "この段を確かめる" }).click();
    await page.getByRole("button", { name: "次の段へ" }).click();
    await markLine(page, "還気温度は、scale 列を 0.1").click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("au-part")).toContainText("段2 / 3");
    await expect(markLine(page, "還気温度は、scale 列を 0.1")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
  });

  for (const width of [320, 390]) {
    test(`8-7: the whole 予想 figure is above the drawer at ${width}px (L-109・L-376)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("./#/u/8-7");
      await expect(kicker(page)).toContainText("1 / 4");
      await fitsAboveDrawer(page, "au-predict");
    });

    test(`8-7: the whole 確認 figure is above the drawer at ${width}px (L-109・L-403)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("./#/u/8-7");
      await page.getByRole("button", { name: "わからない", exact: true }).click();
      await page.getByRole("button", { name: "たぶんで決定" }).click();
      await next(page).click();
      for (let p = 0; p < 3; p++) {
        await page.getByRole("button", { name: "この段を確かめる" }).click();
        if (p < 2) await page.getByRole("button", { name: "次の段へ" }).click();
      }
      await next(page).click();
      await expect(kicker(page)).toContainText("3 / 4");
      await page.evaluate(() => window.scrollTo(0, 0));
      await fitsAboveDrawer(page, "au-check");
    });
  }
});
