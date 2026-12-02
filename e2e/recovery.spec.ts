import { expect, type Page, test } from "@playwright/test";
import { atStep, makeEvents } from "./a11y/events";

/*
 * つまずきから戻る仕組み 段階1 and 教える人のための機能 (curriculum 0-3):
 * 「使う言葉」 chips and the 前提カード, dotted words, 「教える人へ」, the report text,
 * and 見直すとよい言葉の1枚 (#/words). 1-9 requires 4 concepts and its question has a
 * dotted word (放送), so it is used throughout.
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

/** 1-9 opened, with the 確認 item about the device instance (index 3) picked as the wrong one. */
const missedBacdev = () =>
  makeEvents([
    { type: "unit_started", unit_id: "1-9" },
    { type: "step_entered", unit_id: "1-9", payload: { step: 1 } },
    {
      type: "check_answer",
      unit_id: "1-9",
      payload: { answer: "statement-3", correct: false, choice_index: 3 },
    },
  ]);

const chips = (page: Page) => page.getByRole("list", { name: "使う言葉" });

test.describe("前提カード and dotted words", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("「使う言葉」 lists what the unit requires; a chip opens its card and is recorded", async ({
    page,
  }) => {
    await seed(page, atStep("1-9", 1));
    await page.goto("./#/u/1-9");
    await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
    await expect(chips(page).getByRole("button")).toHaveText([
      "ゲートウェイ",
      "ブロードキャスト",
      "デバイスインスタンス",
      "IPアドレス",
    ]);
    // No 見直すとよい before anything was missed.
    await expect(page.getByText("見直すとよい")).toHaveCount(0);

    const chip = chips(page).getByRole("button", { name: "ブロードキャスト" });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-expanded", "true");
    const card = page.locator(".primer");
    await expect(card.getByRole("heading", { name: "ブロードキャスト（放送）" })).toBeVisible();
    await expect(card).toContainText("同じサブネットの全員に1回で送る");
    await expect(card.getByRole("img", { name: "放送が届く範囲" })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);

    const seen = (await events(page)).filter((e) => e.type === "primer_seen");
    expect(seen.map((e) => e.payload)).toEqual([
      { concept_id: "NET-BCAST", from_unit: "1-9", step: "predict" },
    ]);

    // Another chip replaces the card; the card names the unit that teaches the word.
    await chips(page).getByRole("button", { name: "デバイスインスタンス" }).click();
    await expect(page.locator(".primer")).toHaveCount(1);
    await expect(page.locator(".primer-where")).toContainText("この言葉を教える単元: 1-7");
    await page.locator(".primer").getByRole("button", { name: "閉じる" }).click();
    await expect(page.locator(".primer")).toHaveCount(0);

    // The look-up never blocks the step: the prediction still works.
    await page.getByRole("button", { name: "減らない", exact: true }).click();
    await page.getByRole("button", { name: "たぶんで決定" }).click();
    await expect(page.locator(".dr-next-touch")).toBeVisible();
  });

  test("a dotted word in the question opens the small card and records term_peeked", async ({ page }) => {
    await seed(page, atStep("1-9", 1));
    await page.goto("./#/u/1-9");
    const word = page.locator(".wo-q .term-tap");
    await expect(word).toHaveText("放送");
    await word.click();
    await expect(word).toHaveAttribute("aria-expanded", "true");
    const card = page.locator(".primer.is-compact");
    await expect(card).toContainText("同じサブネットの全員に1回で送る");
    await expect(card.locator(".primer-fig")).toHaveCount(0);
    const peeked = (await events(page)).filter((e) => e.type === "term_peeked");
    expect(peeked.map((e) => e.payload)).toEqual([{ concept_id: "NET-BCAST", step: "predict" }]);
    await word.click();
    await expect(card).toHaveCount(0);
  });

  test("a word missed in a 確認 shows 見直すとよい on its chip", async ({ page }) => {
    await seed(page, missedBacdev());
    await page.goto("./#/u/1-9");
    const chip = chips(page).getByRole("button", { name: /デバイスインスタンス/ });
    await expect(chip).toContainText("見直すとよい");
    await expect(chips(page).getByText("見直すとよい")).toHaveCount(1);
  });
});

test.describe("教える人のための機能", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("「教える人へ」 is folded at the end of the unit", async ({ page }) => {
    await seed(page, atStep("1-9", 4));
    await page.goto("./#/u/1-9");
    const summary = page.locator("details.mentor summary");
    await expect(summary).toHaveText("教える人へ");
    await expect(page.getByText("作業届や立会いの書式", { exact: false })).toBeHidden();
    await summary.click();
    await expect(page.getByText("作業届や立会いの書式", { exact: false })).toBeVisible();
  });

  test("the report text holds the unit, content_ver, step and the choices picked", async ({ page }) => {
    await seed(page, atStep("1-9", 3));
    await page.goto("./#/u/1-9");
    await expect(page.locator(".step-kicker")).toContainText("3 / 4");
    await page.getByRole("button", { name: /読む機器のデバイスインスタンス/ }).click();
    await page.getByRole("button", { name: /範囲を決めずに Who-Is/ }).click();
    await expect(page.locator(".wo-fix")).toBeVisible();

    const checks = (await events(page)).filter((e) => e.type === "check_answer");
    expect(checks.map((e) => e.payload.choice_index)).toEqual([3, 2]);

    await page.getByRole("button", { name: "この解説に誤りがあると思ったら" }).click();
    await page.getByLabel("気づいたこと").fill("放送の説明を確かめたいです");
    const text = page.getByLabel("報告の文");
    await expect(text).toHaveValue(/単元: 1-9 .*（content_ver 3）/);
    await expect(text).toHaveValue(/ステップ: 確認/);
    await expect(text).toHaveValue(/4番目「読む機器のデバイスインスタンスを/);
    await expect(text).toHaveValue(/3番目「運用中の建物で、範囲を決めずに/);
    await expect(text).toHaveValue(/気づいたこと: 放送の説明を確かめたいです/);
    expect(await noHorizontalScroll(page)).toBe(true);
    // Nothing is sent: no new kind of event is recorded for the report.
    expect(
      (await events(page)).some(
        (e) =>
          !["unit_started", "step_entered", "check_answer", "hint_used", "backtrack_offered"].includes(
            e.type,
          ),
      ),
    ).toBe(false);
  });

  test("見直すとよい言葉の1枚 lists the missed word with the unit that teaches it", async ({ page }) => {
    await seed(page, missedBacdev());
    await page.goto("./#/glossary");
    await page.getByRole("link", { name: /見直すとよい言葉の1枚/ }).click();
    await expect(page.getByRole("heading", { name: "見直すとよい言葉", level: 1 })).toBeVisible();
    const item = page.locator(".rw-item");
    await expect(item).toHaveCount(1);
    await expect(item.getByRole("heading")).toContainText("デバイスインスタンス");
    await expect(item).toContainText("見直すとよい");
    await expect(item.getByRole("link", { name: /1-7/ })).toHaveAttribute("href", "#/u/1-7");
    await expect(page.getByRole("button", { name: "印刷する" })).toBeVisible();
    // The bottom tab stays on 用語集.
    await expect(page.getByRole("link", { name: "用語集", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // On paper: no bars and no buttons.
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".tabs")).toBeHidden();
    await expect(page.getByRole("button", { name: "印刷する" })).toBeHidden();
  });

  test("見直すとよい言葉 says so when there is nothing to look at again", async ({ page }) => {
    await page.goto("./#/words");
    await expect(page.getByText("いまは見直すとよい言葉はありません。")).toBeVisible();
    await expect(page.getByRole("button", { name: "印刷する" })).toHaveCount(0);
  });
});
