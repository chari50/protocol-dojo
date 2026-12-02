import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { parseUnit } from "../../src/content/parse";
import type { Unit } from "../../src/content/schema";
import type { LearnerEvent } from "../../src/core/log";
import { encodeEvents } from "../../src/core/log/import";
import { afterFirst, atStep, IPHONE_SAFARI, makeEvents, someTerms, U0_DONE } from "./events";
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

/** Recommended order of unit ids ("1-2" before "1-10"), as src/content/load.ts sorts them. */
export const byOrder = (a: Unit, b: Unit) => {
  const n = (id: string) => id.split("-").map(Number);
  const [at = 0, au = 0] = n(a.id);
  const [bt = 0, bu = 0] = n(b.id);
  return at * 100 + au - (bt * 100 + bu);
};

/** Units a learner can open: every content/units/*.md without `hidden: true`, in course order. */
export const UNITS: Unit[] = readdirSync(unitsDir)
  .filter((f) => f.endsWith(".md"))
  .map((f) => parseUnit(`/content/units/${f}`, readFileSync(join(unitsDir, f), "utf8")))
  .filter((u) => !u.hidden)
  .sort(byOrder);

/**
 * The first two required units in course order. The app derives the first one the same
 * way (U0 leads into it, the きっかけ dialog follows it), so these screens keep working
 * when units are added in front.
 */
const [FIRST, SECOND] = UNITS.filter((u) => u.required) as [Unit, Unit];

const STEP_NAMES = ["予想", "触る", "確認", "今日の用語"];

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
      { type: "unit_started", unit_id: FIRST.id },
      { type: "step_entered", unit_id: FIRST.id, payload: { step: 1 } },
      { type: "step_entered", unit_id: FIRST.id, payload: { step: 2 } },
      { type: "term_added", unit_id: FIRST.id, payload: { term_id: FIRST.term_id, mode: "chip" } },
    ],
    device,
  );

const cueHeading = (page: Page) => page.getByRole("heading", { name: "次は、いつ開きますか？" });

/** makeEvents, with each event moved `daysAgo` days into the past (おかえり, ふりかえり日). */
const aged = (list: [Parameters<typeof makeEvents>[0][number], number][]) =>
  makeEvents(list.map(([e]) => e)).map((e, i) => ({
    ...e,
    device_ts: new Date(Date.parse(e.device_ts) - (list[i]?.[1] ?? 0) * 86_400_000)
      .toISOString()
      .replace("Z", "+00:00"),
  }));

/** The first unit learned and a cue chosen `days` ago; the second left at step 2. */
const awayLog = (days: number, recent = false) =>
  aged([
    ...U0_DONE.map((e) => [e, days] as [typeof e, number]),
    [{ type: "unit_started", unit_id: FIRST.id }, days],
    [{ type: "check_answer", unit_id: FIRST.id, payload: { correct: true, fixed: true } }, days],
    [{ type: "term_added", unit_id: FIRST.id, payload: { term_id: FIRST.term_id, mode: "chip" } }, days],
    [{ type: "unit_completed", unit_id: FIRST.id }, days],
    [{ type: "trigger_set", payload: { cue: "commute", label: "通勤電車で" } }, days],
    [{ type: "unit_started", unit_id: SECOND.id }, days],
    [{ type: "step_entered", unit_id: SECOND.id, payload: { step: 1 } }, days],
    [{ type: "step_entered", unit_id: SECOND.id, payload: { step: 2 } }, days],
    // opened again yesterday (so a ふりかえり日 is not also おかえり)
    ...(recent ? [[{ type: "quick_done" }, 1] as [{ type: "quick_done" }, number]] : []),
  ]);

const welcomeReady = async (page: Page) => {
  await expect(page.getByRole("heading", { name: "おかえりなさい" })).toBeVisible();
};
const reflectReady = (part: string) => async (page: Page) => {
  await expect(page.locator(".rf-kicker")).toContainText(part);
};
/** Skip the mixed review questions of #/reflect. */
const skipReviews = async (page: Page) => {
  for (let i = 0; i < 2; i++) {
    const skip = page.locator(".rv-skip .btn");
    if (await skip.count()) await skip.click();
  }
  await expect(page.locator(".rf-kicker")).toContainText("2 / 3");
};

/*
 * 前提カード, dotted words and 教える人のための機能 (curriculum 0-3 段階1). 1-9 requires
 * 4 concepts and its question has a dotted word (放送); its 確認 item 3 is about the
 * device instance (ADDR-BACDEV), item 2 is the answer.
 */
const RECOVERY_UNIT = "1-9";
const kickerAt = (step: number) => async (page: Page) => {
  await expect(page.locator(".step-kicker")).toContainText(`${step} / 4`);
};
const missedLog = () =>
  makeEvents([
    ...U0_DONE,
    { type: "unit_started", unit_id: RECOVERY_UNIT },
    { type: "step_entered", unit_id: RECOVERY_UNIT, payload: { step: 1 } },
    { type: "check_answer", unit_id: RECOVERY_UNIT, payload: { correct: false, choice_index: 3 } },
  ]);
const RECOVERY_SCREENS: Screen[] = [
  {
    name: `unit ${RECOVERY_UNIT} 使う言葉 (前提カード open, 見直すとよい)`,
    path: `#/u/${RECOVERY_UNIT}`,
    seed: missedLog,
    ready: kickerAt(1),
    act: async (page) => {
      await page.getByRole("list", { name: "使う言葉" }).getByRole("button").nth(1).click();
      await expect(page.locator(".primer-fig")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
  {
    name: `unit ${RECOVERY_UNIT} dotted word (small card)`,
    path: `#/u/${RECOVERY_UNIT}`,
    seed: () => atStep(RECOVERY_UNIT, 1),
    ready: kickerAt(1),
    act: async (page) => {
      await page.locator(".term-tap").first().click();
      await expect(page.locator(".primer.is-compact")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
  {
    name: `unit ${RECOVERY_UNIT} step 3 report (open)`,
    path: `#/u/${RECOVERY_UNIT}`,
    seed: () => atStep(RECOVERY_UNIT, 3),
    ready: kickerAt(3),
    act: async (page) => {
      // The statements are shown in a shuffled order: tap them in turn until the wrong one is found.
      const stmts = page.locator(".wo-stmt");
      for (let i = 0; i < (await stmts.count()) && (await page.locator(".wo-fix").count()) === 0; i++)
        await stmts.nth(i).click();
      await page.getByRole("button", { name: "この解説に誤りがあると思ったら" }).click();
      await expect(page.locator(".report-text")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
  {
    name: `unit ${RECOVERY_UNIT} step 4 教える人へ (open)`,
    path: `#/u/${RECOVERY_UNIT}`,
    seed: () => atStep(RECOVERY_UNIT, 4),
    ready: kickerAt(4),
    act: async (page) => {
      await page.locator("details.mentor summary").click();
      await expect(page.locator("details.mentor p")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
  {
    name: "見直すとよい言葉 (#/words)",
    path: "#/words",
    seed: missedLog,
    ready: async (page) => {
      await expect(page.locator(".rw-item")).toHaveCount(1);
    },
  },
  {
    name: "見直すとよい言葉 (empty)",
    path: "#/words",
    ready: async (page) => {
      await expect(page.locator(".rw-empty")).toBeVisible();
    },
  },
  // 段階2: the words after a wrong 確認 answer, and the band on the unit gone back to.
  {
    name: `unit ${RECOVERY_UNIT} step 3 戻る (after a wrong answer, 前提カード open)`,
    path: `#/u/${RECOVERY_UNIT}`,
    seed: () => atStep(RECOVERY_UNIT, 3),
    ready: kickerAt(3),
    act: async (page) => {
      // file index 3: the device instance, taught in 1-7 (the screen shuffles the order)
      await page.locator('.wo-stmt[data-item="3"]').click();
      await expect(page.getByTestId("backtrack")).toBeVisible();
      await page.getByTestId("backtrack").getByRole("button", { name: "30秒で確かめる" }).click();
      await expect(page.getByTestId("backtrack").locator(".primer")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
  {
    name: "unit 1-7 band (1-9 の確認に戻る)",
    path: "#/u/1-7",
    seed: () =>
      makeEvents([
        { type: "unit_started", unit_id: RECOVERY_UNIT },
        { type: "step_entered", unit_id: RECOVERY_UNIT, payload: { step: 3 } },
        { type: "check_answer", unit_id: RECOVERY_UNIT, payload: { correct: false, choice_index: 3 } },
        {
          type: "backtrack_taken",
          unit_id: RECOVERY_UNIT,
          payload: { from_step: "check", concept_id: "ADDR-BACDEV", to: "unit", to_unit: "1-7" },
        },
      ]),
    ready: async (page) => {
      await expect(page.getByTestId("return-band")).toBeVisible();
    },
    primary: ".nextbar .btn",
  },
];

const REFLECTION_SCREENS: Screen[] = [
  {
    name: "おかえり",
    path: "#/",
    seed: () => awayLog(5),
    ready: welcomeReady,
    primary: ".home-dock .primary",
  },
  {
    name: "おかえり (warm-up answered, きっかけ open)",
    path: "#/",
    seed: () => awayLog(5),
    ready: welcomeReady,
    act: async (page) => {
      await page.locator(".rv-choice").first().click();
      await page.getByRole("button", { name: "たぶんで決定" }).click();
      await page.getByRole("button", { name: "選び直す" }).click();
      await expect(page.locator(".cue-picker")).toBeVisible();
    },
  },
  {
    name: "home (ふりかえり日)",
    path: "#/",
    seed: () => awayLog(8, true),
    ready: async (page) => {
      await expect(page.locator('[data-card="reflection"]')).toBeVisible();
    },
    primary: ".home-dock .primary",
  },
  {
    name: "ふりかえり 1/3 混ぜた復習 (#/reflect)",
    path: "#/reflect",
    seed: () => awayLog(8, true),
    ready: reflectReady("1 / 3"),
  },
  {
    name: "ふりかえり 2/3 自分のAIの回答",
    path: "#/reflect",
    seed: () => awayLog(8, true),
    ready: reflectReady("1 / 3"),
    act: async (page) => {
      await skipReviews(page);
      await page.getByRole("button", { name: "自分のAIの回答を点検する" }).click();
      await page.getByLabel("AIの回答を貼りつけます").fill("40101 をそのまま送ります。");
      await page.locator(".rf-check input").first().check();
    },
  },
  {
    name: "ふりかえり 2/3 用意した回答 (result)",
    path: "#/reflect",
    seed: () => awayLog(8, true),
    ready: reflectReady("1 / 3"),
    act: async (page) => {
      await skipReviews(page);
      await page.getByRole("button", { name: "用意した回答で練習する" }).click();
      await page.locator(".rf-claim").first().click();
      await page.getByRole("button", { name: "点検を終える" }).click();
      await expect(page.getByText("点検の結果です")).toBeVisible();
    },
  },
  {
    name: "ふりかえり 3/3 次のテーマの予想",
    path: "#/reflect",
    seed: () => awayLog(8, true),
    ready: reflectReady("1 / 3"),
    act: async (page) => {
      await skipReviews(page);
      await page.getByRole("button", { name: "今回はとばす" }).click();
      await expect(page.locator(".rf-kicker")).toContainText("3 / 3");
      await page.locator(".rv-choice").nth(1).click();
    },
  },
  {
    name: "home (予想の答え)",
    path: "#/",
    seed: () =>
      aged([
        ...U0_DONE.map((e) => [e, 1] as [typeof e, number]),
        [{ type: "unit_started", unit_id: FIRST.id }, 1],
        [{ type: "unit_completed", unit_id: FIRST.id }, 1],
        [{ type: "trigger_skipped" }, 1],
        [{ type: "forecast_made", payload: { theme: 2, q: "f2-polling", choice: 0, sure: true } }, 1],
      ]),
    ready: async (page) => {
      await expect(page.locator('[data-card="forecast"]')).toBeVisible();
    },
    act: async (page) => {
      await page.getByRole("button", { name: "答えを見る" }).click();
      await expect(page.locator('[data-card="forecast"]')).toContainText("答えは「");
    },
    primary: ".home-dock .primary",
  },
];

export const SCREENS: Screen[] = [
  {
    name: "U0 page 1 (empty storage)",
    path: "#/",
    ready: async (page) => {
      await expect(
        page.getByRole("heading", { name: "この建物の機械室や屋上に、空調機があります。" }),
      ).toBeVisible();
    },
    primary: ".intro-go",
  },
  {
    name: "U0 page 2 (#/u/u0)",
    path: "#/u/u0",
    ready: async (page) => {
      await page.getByRole("button", { name: "次へ" }).click();
      await expect(page.getByRole("button", { name: `${FIRST.id} を始める` })).toBeVisible();
    },
    primary: ".intro-go",
  },
  {
    name: "cue dialog (after the first unit)",
    path: "#/",
    seed: () => afterFirst(FIRST.id),
    ready: async (page) => {
      await expect(cueHeading(page)).toBeVisible();
    },
  },
  {
    name: "cue dialog (自分で書く)",
    path: "#/",
    seed: () => afterFirst(FIRST.id),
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
    seed: () => afterFirst(FIRST.id),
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
    seed: () => afterFirst(FIRST.id),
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
    name: "home (in progress, 全体の地図)",
    path: "#/",
    seed: () => progressLog(),
    ready: async (page) => {
      await expect(page.locator(".home-dock .primary").first()).toContainText("続き");
    },
    act: async (page) => {
      await page.getByRole("heading", { name: "全体の地図" }).scrollIntoViewIfNeeded();
      await expect(page.locator('.map-unit[aria-current="step"]')).toHaveCount(1);
    },
    primary: ".home-dock .primary",
  },
  {
    name: "home (全体の地図, first unit 済み)",
    path: "#/",
    // The first unit in recommended order completed (whatever its number is).
    seed: () => {
      const first = UNITS.filter((u) => u.theme >= 1).sort(byOrder)[0];
      return makeEvents([
        ...U0_DONE,
        ...(first
          ? [
              { type: "unit_started" as const, unit_id: first.id },
              { type: "unit_completed" as const, unit_id: first.id },
              { type: "trigger_skipped" as const },
            ]
          : []),
      ]);
    },
    ready: async (page) => {
      await expect(page.locator(".map-chip[data-state='done']").first()).toBeAttached();
    },
    act: async (page) => {
      await page.locator(".map-chip[data-state='done']").first().scrollIntoViewIfNeeded();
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
  ...REFLECTION_SCREENS,
  ...RECOVERY_SCREENS,
  ...UNITS.flatMap(unitScreens),
];

/** The #import= payload used by the import screens: the progress log from another device. */
export async function importPath(s: Screen): Promise<string> {
  if (s.path !== "#import=") return s.path;
  return `#import=${await encodeEvents(progressLog("other-device"))}`;
}
