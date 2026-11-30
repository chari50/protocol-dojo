import { expect, type Page } from "@playwright/test";

/**
 * Per sim view (frontmatter `sim:`), how to bring a step into its "after" state: the
 * learner has acted and the step shows its feedback, so the suite checks that too.
 * A sim without an entry is still checked at every step as it opens.
 * Keep walkers generic to the sim (no unit-specific text), so every unit using it works.
 */
export type Walker = Partial<Record<number, (page: Page) => Promise<void>>>;

const tapUntil = async (page: Page, buttons: string, done: string) => {
  const n = await page.locator(buttons).count();
  for (let i = 0; i < n && (await page.locator(done).count()) === 0; i++) {
    await page.locator(buttons).nth(i).click();
  }
  await expect(page.locator(done).first()).toBeVisible();
};

export const WALKERS: Record<string, Walker> = {
  wordorder: {
    1: async (page) => {
      await page.locator(".wo-opt").first().click();
      await page.getByRole("button", { name: "確信ありで決定" }).click();
      await expect(page.locator(".wo-reveal")).toBeVisible();
    },
    2: async (page) => {
      for (let i = 0; i < 4; i++) {
        if ((await page.getByTestId("verdict").textContent()) === "実測と合う") break;
        await page.getByRole("button", { name: "次の並べ方" }).click();
      }
      await expect(page.getByTestId("verdict")).toHaveText("実測と合う");
    },
    // The answer may be a statement or a whole answer (「誤りはない」 and so on).
    3: (page) => tapUntil(page, ".wo-stmt, .wo-whole .btn", ".wo-fix"),
    4: async (page) => {
      await tapUntil(page, ".tp-chips button", ".tp-added");
      // The card's 0.2s "fly to the glossary" copy is decoration; check the settled screen.
      await expect(page.locator(".tp-ghost")).toHaveCount(0);
    },
  },
};
