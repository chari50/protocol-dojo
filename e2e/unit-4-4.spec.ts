import { expect, type Page, test } from "@playwright/test";

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });

async function predict(page: Page) {
  await page.getByRole("button", { name: "機器ごとに違う" }).click();
  await page.getByRole("button", { name: "確信ありで決定" }).click();
  await expect(page.locator(".wo-reveal")).toContainText("機器ごとに違います");
  await expect(next(page)).toBeEnabled();
  await next(page).click();
  await expect(page.locator(".step-kicker")).toContainText("2 / 4");
}

test.describe("unit 4-4", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("completes all 4 steps from empty storage and adds the term", async ({ page }) => {
    await page.goto("./#/u/4-4");
    await expect(page.getByText("1 / 4")).toBeVisible();
    await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
    await expect(page.getByText("採点はしません。外れても大丈夫、そのほうが記憶に残ります")).toBeVisible();
    // 「次へ」 waits for a committed prediction.
    await expect(next(page)).toBeDisabled();
    expect(await noHorizontalScroll(page)).toBe(true);
    await predict(page);

    // Touch: the gateway starts on CDAB; ABCD is one step back.
    await expect(page.getByTestId("verdict")).toHaveText("実測と合わない");
    await expect(next(page)).toBeDisabled();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "前の並べ方" }).click();
    await expect(page.getByTestId("lcd-value")).toHaveText("23.5");
    await expect(page.getByTestId("verdict")).toHaveText("実測と合う");
    await expect(next(page)).toBeEnabled();
    await next(page).click();

    // Check: no statement can be called wrong from this answer alone; the answer is a whole answer.
    await expect(page.locator(".step-kicker")).toContainText("3 / 4");
    await expect(page.getByText("誤っている説明はどれでしょう？")).toBeVisible();
    await expect(page.getByText("40001")).toHaveCount(0);
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: /1つ目のレジスタを上位のワードにして/ }).click();
    await expect(page.getByText("誤りとは言い切れません", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "誤りはない" }).click();
    await expect(page.getByText("「誤りはない」とも言い切れません", { exact: false })).toBeVisible();
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "この情報では決められない" }).click();
    await expect(page.getByText("答えは「この情報では決められない」です。", { exact: false })).toBeVisible();
    await expect(page.locator(".wo-fix-do mark")).toHaveCount(2);
    await expect(page.locator(".wo-fix")).toContainText("Modbus V1.1b3 §4.2");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    // Term: pick the definition word.
    await expect(page.locator(".step-kicker")).toContainText("4 / 4");
    await expect(page.getByText("クラウドへ送るデータ")).toBeVisible();
    // A question above the chips; the sentence that names the word waits for the pick.
    await expect(page.getByText("2つのレジスタの並べ方を、何と呼ぶでしょう？")).toBeVisible();
    await expect(page.getByText("これをワード順と呼びます。")).toHaveCount(0);
    // TermPicker: a wrong word records nothing; the glossary word adds the term.
    await page.getByRole("button", { name: "番地", exact: true }).click();
    await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
    await expect(page.getByText("これをワード順と呼びます。")).toHaveCount(0);
    await page.getByRole("button", { name: "ワード順", exact: true }).click();
    await expect(page.getByText("用語集に追加")).toBeVisible();
    await expect(page.locator(".tp-name")).toHaveText("これをワード順と呼びます。");
    await expect(
      page.getByText("これで、AIがワード順を確かめずに2つのレジスタをつなげたときに、誤りを指摘できます。"),
    ).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);

    const log = await events(page);
    const term = log.find((e) => e.type === "term_added");
    expect(term?.payload).toEqual({ term_id: "T4-WORDORDER-01", mode: "chip" });
    const fixed = log.find((e) => e.type === "check_answer" && e.payload.correct === true);
    expect(fixed?.payload.fixed).toBe(true);
    expect(log.some((e) => e.type === "prediction")).toBe(true);
    expect(log.some((e) => e.type === "hint_used")).toBe(true);

    const done = page.getByRole("button", { name: "今日はここまで" });
    const more = page.getByRole("button", { name: "もう1つ" });
    const [a, b] = [await done.boundingBox(), await more.boundingBox()];
    expect(a?.width).toBeCloseTo(b?.width ?? 0, 0);
    expect(a?.height).toBeCloseTo(b?.height ?? 0, 0);
    await done.click();
    await expect(page).toHaveURL(/#\/$/);
    const completed = (await events(page)).find((e) => e.type === "unit_completed" && e.unit_id === "4-4");
    // 4-5 does not exist yet: the preview is stored, the home ignores it until it does.
    expect(completed?.payload.next_preview_unit).toBe("4-5");
  });

  test("「次へ」 on the touch step waits for the right order or all 4 tried", async ({ page }) => {
    await page.goto("./#/u/4-4");
    await predict(page);
    await expect(page.locator(".wo-tried-h")).toContainText("1 / 4");
    await expect(next(page)).toBeDisabled();
    // CDAB -> BADC -> DCBA: still wrong, still disabled.
    await page.getByRole("button", { name: "次の並べ方" }).click();
    await expect(page.locator(".wo-tried-h")).toContainText("2 / 4");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "次の並べ方" }).click();
    await expect(page.locator(".wo-tried-h")).toContainText("3 / 4");
    await expect(next(page)).toBeDisabled();
    // -> ABCD: the fourth order, and the right one.
    await page.getByRole("button", { name: "次の並べ方" }).click();
    await expect(page.getByTestId("verdict")).toHaveText("実測と合う");
    await expect(next(page)).toBeEnabled();
  });

  test("a reload mid-unit resumes on the same step", async ({ page }) => {
    await page.goto("./#/u/4-4");
    await predict(page);
    await page.getByRole("button", { name: "次の並べ方" }).click();
    await page.reload();
    await expect(page.locator(".step-kicker")).toContainText("2 / 4");
    await expect(page.locator(".step-kicker")).toContainText("触る");
    await expect(page.locator('.wo-tried li[data-order="BADC"]')).toHaveClass(/now/);
    await expect(next(page)).toBeDisabled();
    // The prediction is remembered too.
    await expect(page.getByText("あなたの予想：機器ごとに違う", { exact: false })).toBeVisible();
    await page.goto("./#/");
    await page.goto("./#/u/4-4");
    await expect(page.locator(".step-kicker")).toContainText("触る");
  });
});
