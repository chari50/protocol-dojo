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
  // ---- 入門 units 1-1 to 1-3 (drill steps: 予想・確認・用語 are shared)
  path: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      const taps = page.locator(".p1-tap");
      for (let i = 0; i < (await taps.count()); i++) await taps.nth(i).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  protocols: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Try the choices in turn until each card is matched.
      for (let guard = 0; guard < 40 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const card = await page.getByTestId("pr-card").textContent();
        const picks = page.locator(".pr-pick");
        for (let i = 0; i < (await picks.count()); i++) {
          await picks.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("pr-card").textContent()) !== card) break;
        }
      }
      await expect(page.locator(".pr-done")).toBeVisible();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  bits: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Make each target shown in the controller head (「目標 00 FF」) switch by switch.
      for (let guard = 0; guard < 4; guard++) {
        const head = (await page.locator(".bt-scene .ctl-head .proto").textContent()) ?? "";
        const m = /目標 ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(head);
        if (!m) break;
        const want = Number.parseInt(`${m[1]}${m[2]}`, 16);
        const sw = page.locator("button.bt-sw");
        for (let i = 0; i < 16; i++) {
          const on = (await sw.nth(i).getAttribute("aria-pressed")) === "true";
          const should = Math.floor(want / 2 ** (15 - i)) % 2 === 1;
          if (on !== should) await sw.nth(i).click();
        }
        await expect(page.getByTestId("dec")).toHaveText(String(want));
      }
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
};

async function predictFirst(page: Page) {
  await page.locator(".wo-opt").first().click();
  await page.getByRole("button", { name: "確信ありで決定" }).click();
  await expect(page.locator(".wo-reveal")).toBeVisible();
}

async function pickTerm(page: Page) {
  await tapUntil(page, ".tp-chips button", ".tp-added");
  // The card's 0.2s "fly to the glossary" copy is decoration; check the settled screen.
  await expect(page.locator(".tp-ghost")).toHaveCount(0);
}
