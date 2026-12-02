import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import {
  exposesSecret,
  outboxBacklog,
  REDACTED,
  redact,
  retryAfterWait,
  retryDelaySeconds,
  sendOutcome,
} from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  ACT_ORDER,
  actOf,
  HTTPS_DONE,
  HTTPS_VARIANTS,
  httpsFeedback,
  httpsProgress,
  httpsSheetTouch,
  httpsVars,
  SCENES,
} from "./https-variants";
import {
  edgeRows,
  OUTBOX_DONE,
  OUTBOX_VARIANTS,
  outboxSheetStage,
  outboxSheetTouch,
  outboxSim,
  outboxVars,
  RETENTION_H,
  SCENE_INTERVAL_S,
  SCENE_POINTS,
  TASKS,
  taskText,
} from "./outbox-variants";
import {
  CHOICE_ORDER,
  choiceOf,
  LINES,
  LOG_MASKED,
  SECRET_DONE,
  SECRET_VARIANTS,
  secretFeedback,
  secretProgress,
  secretSheetTouch,
  secretVars,
} from "./secret-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 6-1 (https), 6-2 (outbox) and 8-2 (secret). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "6-1",
    sim: "https",
    variants: HTTPS_VARIANTS,
    vars: (v: unknown) => httpsVars(v as never),
    done: HTTPS_DONE,
  },
  {
    id: "6-2",
    sim: "outbox",
    variants: OUTBOX_VARIANTS,
    vars: (v: unknown) => outboxVars(v as never),
    done: OUTBOX_DONE,
  },
  {
    id: "8-2",
    sim: "secret",
    variants: SECRET_VARIANTS,
    vars: (v: unknown) => secretVars(v as never),
    done: SECRET_DONE,
  },
] as const;

const ABSOLUTE = [
  "すべて",
  "全て",
  "必ず",
  "ゼロ",
  "だけ",
  "どれも",
  "絶対",
  "常に",
  "一切",
  "決して",
  ...ABSOLUTE_NEGATIVES,
];

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, done }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("has its view registered with the sheet texts, and one holdout", () => {
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetTouch).toBeDefined();
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the two learning versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    const learning = variants.map((v, i) => (v.holdout ? null : answers[i])).filter((a) => a !== null);
    expect(new Set(learning).size).toBe(learning.length);
    for (const a of answers) {
      expect(a).not.toBe("");
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
    }
    // The other options are filled and differ from the answer in every version.
    for (const v of variants) {
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
      expect(fill(c.predict.answer, vars(v))).not.toMatch(/\{\w+\}/);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words, a correct claim with one, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    // 「〜ので、」 is not only on the answer (L-054).
    if (wrong?.text.includes("ので、")) expect(right.some((s) => s.text.includes("ので、"))).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toBeDefined();
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term, names it after the pick, and uses the word before it (L-013・L-238)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    if (id === "6-1") {
      // L-238: 触る no longer says the word (term-touch.test.ts); the 確認 uses it, undefined.
      expect(done).not.toContain(c.term.word);
      const check = [c.check.asked, c.check.explain, ...c.check.statements.map((s) => s.text)].join("\n");
      expect(check).toContain(c.term.word);
    } else expect(done).toContain(c.term.word); // 6-2・8-2 are on term-touch.test.ts's KNOWN list
    // The title and goal do not say the term (L-096).
    expect(unit.title).not.toContain(c.term.word);
    expect(unit.goal).not.toContain(c.term.word);
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });
});

describe("6-1 https", () => {
  it("takes every reply's meaning from the engine (the product's classify_response)", () => {
    expect(sendOutcome(200)).toBe("delivered");
    expect(sendOutcome(401)).toBe("auth");
    expect(sendOutcome(429)).toBe("retry");
    expect(sendOutcome(422)).toBe("reject");
    expect(retryAfterWait(30)).toBe(30);
    expect(retryAfterWait(3600)).toBe(120);
    expect(SCENES.map((s) => [s.key, actOf(s)])).toEqual([
      ["ok", "drop"],
      ["token", "auth"],
      ["rate", "retry"],
      ["cert", "retry"],
    ]);
  });

  it("offers more choices than answers, one that fits no scene, and not the first answer first", () => {
    const answers = new Set(SCENES.map(actOf));
    expect(ACT_ORDER.length).toBeGreaterThan(answers.size);
    expect(ACT_ORDER.filter((k) => !answers.has(k))).toEqual(["lose"]);
    expect(ACT_ORDER[0]).not.toBe(actOf(SCENES[0] as never));
    // The last scene's answer is also the answer of an earlier one (no elimination, L-043).
    const last = SCENES.at(-1);
    expect(SCENES.slice(0, -1).some((s) => actOf(s) === actOf(last as never))).toBe(true);
  });

  it("counts only a pick for the scene being asked, and does not tell the answer after a wrong one", () => {
    const p = httpsProgress([
      { action: "act", scene: "token", pick: "auth" }, // not this scene: ignored
      { action: "act", scene: "ok", pick: "retry" },
      { action: "act", scene: "ok", pick: "drop" },
      { action: "act", scene: "token", pick: "bogus" },
    ]);
    expect(p.done).toEqual(["ok"]);
    expect(p.current?.key).toBe("token");
    for (const scene of SCENES)
      for (const pick of ACT_ORDER) {
        const fb = httpsFeedback({ scene, pick, right: pick === actOf(scene) });
        if (pick !== actOf(scene)) expect(fb).not.toContain(scene.note);
        expect(fb).not.toMatch(/必ず|絶対/);
      }
    expect(httpsProgress(SCENES.map((s) => ({ action: "act", scene: s.key, pick: actOf(s) }))).finished).toBe(
      true,
    );
  });

  it("puts the notes shown after a right pick under 「選んだあとに出る文」 in the sheet", () => {
    const text = httpsSheetTouch();
    const cut = text.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const s of SCENES) {
      expect(text.indexOf(s.scene)).toBeLessThan(cut);
      expect(text.indexOf(s.note)).toBeGreaterThan(cut);
    }
    expect(text).toContain('"gateway_ts"');
  });

  it("asks about two different replies in the learning versions", () => {
    expect(HTTPS_VARIANTS.filter((v) => !v.holdout).map((v) => sendOutcome(v.status))).toEqual([
      "retry",
      "auth",
    ]);
  });
});

describe("6-2 outbox", () => {
  it("counts the outbox from the engine, with the retention in one learning version", () => {
    const b = OUTBOX_VARIANTS.map((v) => outboxBacklog(v.points, v.intervalS, v.outageS));
    expect(b.map((x) => x.kept)).toEqual([60, 864, 96]);
    expect(b.map((x) => x.dropped)).toEqual([0, 288, 0]);
    for (const [i, v] of OUTBOX_VARIANTS.entries()) expect(outboxVars(v).right).toBe(String(b[i]?.kept));
    expect(outboxVars(OUTBOX_VARIANTS[1] as never).answer).toContain(`${RETENTION_H}時間より古い 288件`);
  });

  it("backs off 30 s, 60 s, 120 s … up to 15 minutes (drain.py retry_delay)", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(retryDelaySeconds)).toEqual([30, 60, 120, 240, 480, 900, 900]);
  });

  it("walks the three tasks in order: cut and wait, restore, a long cut", () => {
    let acts: Record<string, unknown>[] = [{ action: "advance", hours: 1 }]; // line up: ignored
    expect(outboxSim(acts).kept).toBe(0);
    acts = [...acts, { action: "line", up: false }, { action: "advance", hours: 1 }];
    let sim = outboxSim(acts);
    expect(sim.kept).toBe(12);
    expect(sim.reached).toBe(1);
    expect(edgeRows(sim)?.oldest).toContain("12/1 10:10");
    expect(edgeRows(sim)?.newest).toContain("12/1 11:00");
    acts = [...acts, { action: "line", up: true }];
    sim = outboxSim(acts);
    expect([sim.kept, sim.delivered, sim.reached]).toEqual([0, 12, 2]);
    acts = [...acts, { action: "line", up: false }, { action: "advance", hours: 96 }];
    sim = outboxSim(acts);
    expect([sim.kept, sim.dropped, sim.done]).toEqual([864, 288, true]);
    // The oldest item left is 24 hours after the cut.
    expect(edgeRows(sim)?.oldest).toContain("12/2 10:10");
  });

  it("states the same scene in the 触る, the 確認 and the figures", () => {
    const c = parseDrillContent(read("6-2").sections);
    expect(SCENE_POINTS).toHaveLength(2);
    expect(c.check.asked).toContain(`AHU-1 の2点を${SCENE_INTERVAL_S / 60}分ごとに読み`);
    expect(c.check.asked).toContain(`${RETENTION_H}時間`);
    expect(c.check.explain).toContain(`1時間に ${outboxBacklog(2, SCENE_INTERVAL_S, 3600).kept}件`);
    expect(outboxSheetStage(OUTBOX_VARIANTS[0] as never, "predict")).toContain("値が変わらなくても毎回送る");
    expect(taskText(TASKS[0]).done).toContain("12件");
  });

  it("writes each task's text from the counts when it was done, not from the example", () => {
    // Cut, press 1 hour twice, restore: the outbox held 24 when it was sent.
    const acts = [
      { action: "line", up: false },
      { action: "advance", hours: 1 },
      { action: "advance", hours: 1 },
      { action: "line", up: true },
    ];
    const sim = outboxSim(acts);
    expect(sim.delivered).toBe(24);
    expect(sim.records.map((r) => r.sent)).toEqual([0, 24]);
    const [short, restore] = sim.records;
    // The short task was reached at 1 hour, before the second press.
    expect(taskText("short", short as never).done).toContain("＝ 12件");
    expect(taskText("restore", restore as never).done).toContain("outbox の 24件を古い順に送り");
    expect(taskText("restore", restore as never).done).not.toContain("12件");
    // Then 1 hour and 4 days: the long task is reached at 97 hours.
    const long = outboxSim([
      ...acts,
      { action: "line", up: false },
      { action: "advance", hours: 1 },
      { action: "advance", hours: 96 },
    ]);
    const rec = long.records[2];
    expect(rec?.outageS).toBe(97 * 3600);
    const b = outboxBacklog(2, SCENE_INTERVAL_S, 97 * 3600, RETENTION_H * 3600);
    expect(taskText("long", rec as never).done).toContain(
      `97時間に読んだのは ${b.read}件ですが、outbox に残っているのは ${b.kept}件です。`,
    );
    expect(long.kept).toBe(b.kept);
  });

  it("puts the texts shown after a task under the later heading in the sheet", () => {
    const text = outboxSheetTouch();
    const cut = text.indexOf("ためしたあとに出る文");
    for (const k of TASKS) {
      expect(text.indexOf(taskText(k).title)).toBeLessThan(cut);
      expect(text.indexOf(taskText(k).done)).toBeGreaterThan(cut);
    }
  });
});

describe("8-2 secret", () => {
  it("decides which lines hold a secret with the engine, as the product's settings do", () => {
    expect(exposesSecret("token", "abc123")).toBe(true);
    expect(exposesSecret("token_env", "GATEWAY_API_TOKEN")).toBe(false);
    expect(exposesSecret("password_env", "GATEWAY_OPCUA_PASSWORD")).toBe(false);
    expect(exposesSecret("base_url", "https://gw:x@ingest.example.com/v1")).toBe(true);
    expect(exposesSecret("base_url", "https://ingest.example.com/v1")).toBe(false);
    expect(exposesSecret("ca_cert", "/etc/facility-point-gateway/internal-ca.pem")).toBe(false);
    expect(LINES.map((l) => [l.key, choiceOf(l)])).toEqual([
      ["base", "keep"],
      ["token", "move"],
      ["verify", "keep"],
      ["urlcred", "move"],
      ["ca", "keep"],
      ["opcua", "move"],
    ]);
  });

  it("masks the longest secret first, as redact.py does", () => {
    expect(redact("a=tk_7f b=tk_7f3a9c2e", ["tk_7f", "tk_7f3a9c2e"])).toBe(`a=${REDACTED} b=${REDACTED}`);
    expect(LOG_MASKED).toContain(REDACTED);
    expect(LOG_MASKED).not.toContain("tk_");
  });

  it("offers a choice that fits no line, and the hardest line is not last", () => {
    const answers = new Set(LINES.map(choiceOf));
    expect(CHOICE_ORDER.filter((k) => !answers.has(k))).toEqual(["mask"]);
    expect(LINES.at(-1)?.key).not.toBe("urlcred");
    expect(CHOICE_ORDER[0]).not.toBe(choiceOf(LINES[0] as never));
  });

  it("counts only a pick for the line being asked, without the answer after a wrong one", () => {
    const p = secretProgress([
      { action: "place", line: "token", pick: "move" }, // not this line: ignored
      { action: "place", line: "base", pick: "move" },
      { action: "place", line: "base", pick: "keep" },
    ]);
    expect(p.done).toEqual(["base"]);
    expect(p.current?.key).toBe("token");
    for (const line of LINES)
      for (const pick of CHOICE_ORDER)
        if (pick !== choiceOf(line))
          expect(secretFeedback({ line, pick, right: false })).not.toContain(line.note);
  });

  it("puts the notes after the picks under 「選んだあとに出る文」 in the sheet", () => {
    const text = secretSheetTouch();
    const cut = text.indexOf("選んだあとに出る文");
    for (const l of LINES) expect(text.indexOf(l.note)).toBeGreaterThan(cut);
    expect(text).toContain(LOG_MASKED);
  });

  it("asks about a file that shows the token in one learning version and one that does not", () => {
    expect(SECRET_VARIANTS.filter((v) => !v.holdout).map((v) => secretVars(v).right)).toEqual([
      "送れる",
      "送れない",
    ]);
  });
});
