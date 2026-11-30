import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  axe,
  horizontalScroll,
  icons,
  installHelpers,
  notObscured,
  primaryAction,
  stillMotion,
  tapTargets,
  uiContrast,
} from "./a11y/checks";
import { importPath, SCREENS } from "./a11y/screens";

/*
 * Issue #13: every screen × {320px, 200% text, reduced motion} × {light, dark}.
 * Screens (and every non-hidden unit, step by step) are listed in a11y/screens.ts.
 * Runs in the "a11y" project only (see playwright.config.ts).
 * Set A11Y_SHOTS=<dir> to save a screenshot of every combination.
 */

const MODES = [
  // A small phone.
  {
    name: "320px",
    use: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  },
  // A 1280×800 laptop at 200% zoom: every px-sized text is twice as large (WCAG 1.4.4).
  { name: "text 200%", use: { viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 } },
  // A common phone with "reduce motion" on.
  {
    name: "reduced motion",
    use: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce" as const,
    },
  },
];
const SCHEMES = ["light", "dark"] as const;
const SHOTS = process.env.A11Y_SHOTS;

for (const mode of MODES) {
  for (const scheme of SCHEMES) {
    test.describe(`${mode.name} ${scheme}`, () => {
      test.use({ ...mode.use, colorScheme: scheme });

      for (const s of SCREENS) {
        test(s.name, async ({ page }) => {
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          await installHelpers(page);
          if (s.userAgent) {
            await page.addInitScript((ua) => {
              Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua, configurable: true });
            }, s.userAgent);
          }
          const seed = s.seed ? await s.seed() : null;
          if (seed) {
            await page.addInitScript((log) => {
              if (!sessionStorage.getItem("pd.a11y.seeded")) {
                localStorage.setItem("pd.log.v1", log);
                sessionStorage.setItem("pd.a11y.seeded", "1");
              }
            }, JSON.stringify(seed));
          }
          await page.goto(`./${await importPath(s)}`);
          await s.ready(page);
          const primary = await primaryAction(page, s.primary);
          await s.act?.(page);
          // Right after acting, while a 0.2s change would still be running without the setting.
          const motion = mode.use.reducedMotion ? await stillMotion(page) : [];
          // The theme really follows the system setting.
          const dark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
          expect(dark).toBe(scheme === "dark");
          if (SHOTS) {
            mkdirSync(SHOTS, { recursive: true });
            const file = `${mode.name}-${scheme}-${s.name}`.replace(/[^\w一-龠ぁ-んァ-ヶー-]+/g, "_");
            await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
          }

          const problems: Record<string, string[]> = {
            "horizontal scroll": await horizontalScroll(page),
            "primary action": primary,
            "tap targets": await tapTargets(page),
            icons: await icons(page),
            "UI contrast": await uiContrast(page),
            axe: await axe(page),
            "covered by a fixed bar": await notObscured(page),
            motion,
            "page errors": errors,
          };
          const failed = Object.fromEntries(Object.entries(problems).filter(([, v]) => v.length > 0));
          expect(failed).toEqual({});
        });
      }
    });
  }
}
