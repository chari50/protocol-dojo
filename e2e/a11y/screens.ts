import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { parseUnit } from "../../src/content/parse";
import type { Unit } from "../../src/content/schema";
import type { LearnerEvent } from "../../src/core/log";
import { encodeEvents } from "../../src/core/log/import";
import { after11, atStep, IPHONE_SAFARI, makeEvents, someTerms, U0_DONE } from "./events";
import { WALKERS } from "./walkers";

/**
 * Every screen the a11y suite checks. To cover a new screen, add an entry here;
 * new units are picked up from content/units/*.md automatically (every step, and
 * the "after" state too when its sim has a walker in walkers.ts).
 */
export interface Screen {
  name: string;
  /** Hash route, e.g. "#/glossary". */
  path: string;
  /** Browser user agent, when the screen depends on it. */
  userAgent?: string;
  /** Learner log to start from (empty when left out). */
  seed?: () => LearnerEvent[] | Promise<LearnerEvent[]>;
  /** Wait until the screen is shown. */
  ready: (page: Page) => Promise<void>;
  /** Then act on it (open a panel, answer a question); every check except `primary` runs after this. */
  act?: (page: Page) => Promise<void>;
  /** The screen's main action: in the first viewport as the screen opens (unless it flows with the content). */
  primary?: string;
}

const unitsDir = join(import.meta.dirname, "../../content/units");

/** Units a learner can open: every content/units/*.md without `hidden: true`. */
export const UNITS: Unit[] = readdirSync(unitsDir)
  .filter((f) => f.endsWith(".md"))
  .map((f) => parseUnit(`/content/units/${f}`, readFileSync(join(unitsDir, f), "utf8")))
  .filter((u) => !u.hidden);

const STEP_NAMES = ["予想", "触る", "確認", "用語と完了"];

function unitScreens(u: Unit): Screen[] {
  const out: Screen[] = [];
  for (const step of [1, 2, 3, 4]) {
    const open = async (page: Page) => {
      await expect(page.locator(".step-kicker")).toContainText(`${step} / 4`);
    };
    const base = {
      path: `#/u/${u.id}`,
      seed: () => atStep(u.id, step),
      primary: ".nextbar .btn",
    };
    out.push({ ...base, name: `unit ${u.id} step ${step} ${STEP_NAMES[step - 1]}`, ready: open });
    const walk = WALKERS[u.sim]?.[step];
    if (walk) {
      out.push({
        ...base,
        name: `unit ${u.id} step ${step} ${STEP_NAMES[step - 1]} (after)`,
        ready: open,
        act: walk,
      });
    }
  }
  return out;
}

const progressLog = (device?: string) =>
  makeEvents(
    [
      ...U0_DONE,
      { type: "unit_started", unit_id: "1-1" },
      { type: "step_entered", unit_id: "1-1", payload: { step: 1 } },
      { type: "step_entered", unit_id: "1-1", payload: { step: 2 } },
      { type: "term_added", unit_id: "1-1", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } },
    ],
    device,
  );

const cueHeading = (page: Page) => page.getByRole("heading", { name: "次は、いつ開きますか？" });

export const SCREENS: Screen[] = [
  {
    name: "U0 page 1 (empty storage)",
    path: "#/",
    ready: async (page) => {
      await expect(page.getByRole("heading", { name: "この建物の屋上に、空調機があります。" })).toBeVisible();
    },
    primary: ".intro-go",
  },
  {
    name: "U0 page 2 (#/u/u0)",
    path: "#/u/u0",
    ready: async (page) => {
      await page.getByRole("button", { name: "次へ" }).click();
      await expect(page.getByRole("button", { name: /1-1 を始める/ })).toBeVisible();
    },
    primary: ".intro-go",
  },
  {
    name: "cue dialog (after 1-1)",
    path: "#/",
    seed: after11,
    ready: async (page) => {
      await expect(cueHeading(page)).toBeVisible();
    },
  },
  {
    name: "cue dialog (自分で書く)",
    path: "#/",
    seed: after11,
    ready: async (page) => {
      await expect(cueHeading(page)).toBeVisible();
    },
    act: async (page) => {
      await page.getByRole("button", { name: "自分で書く" }).click();
      await page.getByLabel("いつ・何のあとに開きますか").fill("朝の点検のあと");
    },
  },
  {
    name: "cue dialog (chosen)",
    path: "#/",
    seed: after11,
    ready: async (page) => {
      await expect(cueHeading(page)).toBeVisible();
    },
    act: async (page) => {
      await page.getByRole("button", { name: "昼休みに" }).click();
      await expect(page.getByText("次に開くきっかけを「昼休みに」にしました。")).toBeVisible();
    },
  },
  {
    name: "add-to-home guide (iPhone Safari)",
    path: "#/",
    seed: after11,
    userAgent: IPHONE_SAFARI,
    ready: async (page) => {
      await expect(cueHeading(page)).toBeVisible();
    },
    act: async (page) => {
      await page.getByRole("button", { name: "昼休みに" }).click();
      await expect(
        page.getByRole("heading", { name: "ホーム画面に追加すると、記録が消えにくくなります" }),
      ).toBeVisible();
    },
  },
  {
    name: "home (empty)",
    path: "#/",
    seed: () => makeEvents(U0_DONE),
    ready: async (page) => {
      await expect(page.locator(".bld .vh")).toBeAttached();
    },
    primary: ".home-dock .primary",
  },
  {
    name: "30秒だけ (#/quick)",
    path: "#/quick",
    seed: () => progressLog(),
    ready: async (page) => {
      await expect(page.locator(".rv h1")).toBeVisible();
    },
  },
  {
    name: "home (in progress, theme list open)",
    path: "#/",
    seed: () => progressLog(),
    ready: async (page) => {
      await expect(page.locator(".home-dock .primary").first()).toContainText("続き");
    },
    act: async (page) => {
      await page.getByRole("button", { name: /残り\d+テーマを見る/ }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
    },
    primary: ".home-dock .primary",
  },
  {
    name: "glossary (empty)",
    path: "#/glossary",
    ready: async (page) => {
      await expect(page.getByText("まだ用語がありません。")).toBeVisible();
    },
  },
  {
    name: "glossary (cards, 詳しく open)",
    path: "#/glossary",
    seed: someTerms,
    ready: async (page) => {
      await expect(page.getByRole("article")).toHaveCount(2);
    },
    act: async (page) => {
      await page.getByRole("article").first().getByText("詳しく").click();
    },
    primary: "button[aria-controls='gl-export']",
  },
  {
    name: "glossary (AIに渡す panel)",
    path: "#/glossary",
    seed: someTerms,
    ready: async (page) => {
      await expect(page.getByRole("article")).toHaveCount(2);
    },
    act: async (page) => {
      await page.getByRole("button", { name: "AIに渡す" }).click();
      await expect(page.getByTestId("export-preview")).toBeVisible();
    },
  },
  {
    name: "import (link)",
    path: "#import=",
    ready: async (page) => {
      await expect(page.getByRole("heading", { name: "学習記録の取り込み" })).toBeVisible();
      await expect(page.getByRole("button", { name: "取り込む" })).toBeVisible();
    },
    primary: ".import-actions .btn.solid",
  },
  {
    name: "import (done)",
    path: "#import=",
    ready: async (page) => {
      await expect(page.getByRole("button", { name: "取り込む" })).toBeVisible();
    },
    act: async (page) => {
      await page.getByRole("button", { name: "取り込む" }).click();
      await expect(page.getByRole("heading", { name: "取り込みました" })).toBeVisible();
    },
  },
  {
    name: "import (broken link)",
    path: "#import=xxx",
    ready: async (page) => {
      await expect(page.getByRole("alert")).toContainText("読み込めませんでした");
    },
  },
  ...UNITS.flatMap(unitScreens),
];

/** The #import= payload used by the import screens: the progress log from another device. */
export async function importPath(s: Screen): Promise<string> {
  if (s.path !== "#import=") return s.path;
  return `#import=${await encodeEvents(progressLog("other-device"))}`;
}
