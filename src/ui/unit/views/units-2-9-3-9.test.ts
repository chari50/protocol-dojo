import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { checkTermCompany, TERM_COMPANY_KNOWN } from "../../../content/term-company";
import { findTerm, glossary } from "../../../core/glossary";
import {
  BIP_SUBNETS,
  devicesReached,
  firstCycle,
  ipv4Reaches,
  OPC_CHANGE_EVERY_MS,
  publishCycles,
  revisedSampling,
  sampleTimes,
  targetedWhoIsReaches,
  unicastTarget,
  valuesInWindow,
} from "../../../engine";
import { getUnitView } from "../registry";
import {
  BIP_DONE,
  CHECK_FACTS as BIP_FACTS,
  TASKS as BIP_TASKS,
  BIP_VARIANTS,
  BIP_WORDS,
  bipCounts,
  bipSheetStage,
  bipSheetTouch,
  bipSim,
  taskText as bipTaskText,
  bipVars,
  CHECK_RELAYS,
  DIRECT,
  TASK_RELAYS,
} from "./bipnet-variants";
import { parseDrillContent } from "./drill/content";
import {
  OPC_DONE,
  CHECK_FACTS as OPC_FACTS,
  TASKS as OPC_TASKS,
  OPC_VARIANTS,
  OPC_WORDS,
  opcCounts,
  opcSheetStage,
  opcSheetTouch,
  opcSim,
  taskText as opcTaskText,
  opcVars,
  PUBLISH_STEPS,
  predictLines,
  QUEUE,
  SAMPLING_STEPS,
  setupOf,
} from "./opcsub-variants";
import { DEVICES as WHOIS_DEVICES } from "./whois-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 2-9 (opcsub) and 3-9 (bipnet). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "2-9",
    sim: "opcsub",
    variants: OPC_VARIANTS,
    vars: (v: unknown) => opcVars(v as never),
    done: OPC_DONE,
    stage: (v: unknown, step: "predict" | "check") => opcSheetStage(v as never, step),
    /** The term's word and the setting names that spell it (L-055・L-166・5-6/5-8 review). */
    parts: ["Subscription", "subscription", "サブスクリプション", "購読"],
  },
  {
    id: "3-9",
    sim: "bipnet",
    variants: BIP_VARIANTS,
    vars: (v: unknown) => bipVars(v as never),
    done: BIP_DONE,
    stage: (v: unknown, step: "predict" | "check") => bipSheetStage(v as never, step),
    parts: ["BBMD", "bbmd", "Broadcast Management"],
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
const REASONS = ["ので、", "よう、", "ように、", "ため、"];
const conceptsText = readFileSync(new URL("../../../../content/concepts.json", import.meta.url), "utf8");

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, done, stage, parts }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("is a required deep unit with its view, the sheet texts and one holdout", () => {
    expect(unit.sim).toBe(sim);
    expect(unit.level).toBe("deep");
    expect(unit.required).toBe(true);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(view?.sheetAfterTerm).toBeTypeOf("function");
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the learning versions and is no number of the setup", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    const learning = variants.map((v, i) => (v.holdout ? null : answers[i])).filter((a) => a !== null);
    expect(new Set(learning).size).toBe(learning.length);
    for (const [i, v] of variants.entries()) {
      const a = answers[i] ?? "";
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
      expect([...fill(c.predict.question, vars(v))].length).toBeLessThanOrEqual(40);
      expect(fill(c.predict.answer, vars(v))).not.toMatch(/\{\w+\}/);
      // The 2-7/2-8 judge: the answer is no number printed in the setup (L-186).
      const n = a.replace(/[^\d]/g, "");
      const fig = stage(v, "predict");
      expect(fig.match(/\d+/g) ?? [], v.id).not.toContain(n);
      // The answer text names every counted one and one not counted (L-145・L-308).
      expect(fill(c.predict.answer, vars(v))).toMatch(new RegExp(`^${a}です。`));
    }
  });

  it("has a 確認 whose wrong claim has no absolute words or lone reason, a correct claim with one, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    for (const r of REASONS)
      if (wrong?.text.includes(r)) expect(right.some((s) => s.text.includes(r), r)).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("keeps the word off everything before the 用語 step but one 「・」 list in the 解説 (L-055・L-358)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(touch).not.toBe("");
    for (const w of parts) {
      expect(touch, w).not.toContain(w);
      expect(done, w).not.toContain(w);
      expect(c.term.question, w).not.toContain(w);
      expect(unit.title).not.toContain(w);
      expect(unit.goal).not.toContain(w);
      expect(unit.can_do).not.toContain(w);
      expect(unit.mentor_note ?? "", w).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      expect(unit.sections.問い).not.toContain(w);
      for (const v of variants) {
        for (const x of Object.values(vars(v))) expect(x, w).not.toContain(w);
        for (const step of ["predict", "check"] as const) expect(stage(v, step), w).not.toContain(w);
      }
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
      expect(c.check.asked).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(c.check.explain).toContain(c.term.word);
    // L-358: the one use is inside a 「・」 list with the distractors and a fourth word.
    expect(id in TERM_COMPANY_KNOWN).toBe(false);
    expect(checkTermCompany(id, unit.sections)).toEqual({ failures: [], warnings: [] });
    const list = c.check.explain.split("。").find((x) => x.includes(c.term.word)) ?? "";
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    for (const d of wrongs) expect(list, d).toContain(d);
    expect((list.match(/・/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // L-157・L-307: distractors are no glossary word, not on 触る, not in concepts.json, and each
    // is used once before the 用語 step (in that list only).
    for (const d of wrongs) {
      expect(
        glossary.map((e) => e.word.ja),
        d,
      ).not.toContain(d);
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(conceptsText, d).not.toContain(d);
      expect(unit.mentor_note ?? "", d).not.toContain(d);
      const before = `${fill(c.predict.answer, vars(variants[0]))}\n${check}`;
      expect(before.split(d).length - 1, d).toBe(1);
    }
    // L-315: the 前提カード・戻るカード of this unit's concepts never show the word.
    const primers = new Map(
      concepts.flatMap((x) =>
        x.primer
          ? [
              [
                x.primer,
                readFileSync(new URL(`../../../../content/${x.primer}`, import.meta.url), "utf8"),
              ] as const,
            ]
          : [],
      ),
    );
    expect(checkTermInConcepts(unit, concepts, primers)).toEqual([]);
    const taught = concepts.find((x) => x.id === unit.teaches?.[0]);
    for (const w of parts) {
      expect(taught?.name).not.toContain(w);
      expect(taught?.short).not.toContain(w);
      expect(JSON.stringify(taught?.aliases)).not.toContain(w);
    }
    // The 確認's source shown on the 戻るカード never names the word either.
    for (const cl of unit.claims ?? []) expect(cl.source).not.toContain(c.term.word);
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094), and says 返事 nowhere (L-044)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
    const all = [...Object.values(unit.sections), done, touch].join("\n");
    expect(all).not.toContain("返事");
    expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
  });

  it("keeps the words before the notes on the touch sheet", () => {
    const cut = touch.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    const [tasks, text, words] =
      sim === "opcsub"
        ? [OPC_TASKS, (k: string) => opcTaskText(k as never), OPC_WORDS]
        : [BIP_TASKS, (k: string) => bipTaskText(k as never), BIP_WORDS];
    for (const k of tasks) expect(touch.indexOf(text(k).done)).toBeGreaterThan(cut);
    for (const [w] of words) expect(touch.indexOf(w)).toBeLessThan(cut);
  });
});

describe("2-9 opcsub", () => {
  const unit = read("2-9");
  const c = parseDrillContent(unit.sections);

  it("samples at (k − ½)·S, never on a notification or on a change of the value (L-179)", () => {
    expect(sampleTimes(250, 0, 1000)).toEqual([125, 375, 625, 875]);
    expect(sampleTimes(250, 1000, 2000)).toEqual([1125, 1375, 1625, 1875]);
    const combos = [
      ...SAMPLING_STEPS.flatMap((s) => PUBLISH_STEPS.map((p) => [revisedSampling(s, 200), p] as const)),
      ...OPC_VARIANTS.map((v) => [v.samplingMs, v.publishingMs] as const),
    ];
    for (const [s, p] of combos)
      for (const t of sampleTimes(s, 0, 4 * p)) {
        expect(t % OPC_CHANGE_EVERY_MS, `${s}/${p}/${t}`).not.toBe(0);
        expect(t % p, `${s}/${p}/${t}`).not.toBe(0);
      }
  });

  it("takes the 予想 answer from the engine; the near misses are both ends and every change", () => {
    expect(OPC_VARIANTS.map((v) => opcCounts(v).right)).toEqual([4, 5, 6]);
    for (const v of OPC_VARIANTS) {
      const k = opcCounts(v);
      expect(k.ends).toBe(k.right + 1);
      expect(k.changes).toBe(QUEUE);
      expect(firstCycle(setupOf(v)).dropped).toEqual([]);
      // The rule that decides it is in the figure (L-165・L-359).
      const fig = predictLines(v).join("\n");
      // The offset of the samples is in the figure too, and matches the engine's first sample.
      expect(fig).toContain(`通知の ${v.samplingMs / 2}ms あとから ${v.samplingMs}ms ごとに値を見る`);
      expect(firstCycle(setupOf(v)).sampled[0]).toBe(v.samplingMs / 2);
      expect(fig).toContain("数え方");
      expect(opcVars(v).answer).toContain(
        `${v.publishingMs + v.samplingMs / 2}ms に見る値は、次の通知に入ります`,
      );
    }
    const [a, b] = OPC_VARIANTS.map(opcVars);
    expect(a?.w1).toBe(b?.right);
  });

  it("marks a task done only in the state it asks for", () => {
    const a = OPC_VARIANTS[0] as (typeof OPC_VARIANTS)[number];
    expect(opcSim(a, []).done).toEqual([]);
    const set = (knob: string, to: number) => ({ action: "set", knob, to });
    expect(opcSim(a, [set("queue", 1)]).done).toEqual(["queue1"]);
    expect(opcSim(a, [set("sampling", 100)]).done).toEqual(["revised"]);
    expect(opcSim(a, [set("queue", 2)]).done).toEqual(["overflow"]);
    expect(opcSim(a, [set("queue", 5)]).done).toEqual([]);
    expect(opcSim(a, [set("queue", 5), set("publishing", 2000)]).done).toEqual(["overflow"]);
    expect(opcSim(a, [set("queue", 7)]).queue).toBe(QUEUE);
    const q1 = firstCycle({ ...setupOf(a), queueSize: 1 });
    expect(q1.sent).toEqual([875]);
    expect(q1.overflow).toBe(false);
    const q2 = firstCycle({ ...setupOf(a), queueSize: 2 });
    expect(q2.sent).toEqual([625, 875]);
    expect(q2.dropped).toEqual([125, 375]);
    expect(q2.overflow).toBe(true);
  });

  it("asks the 確認 about a publishing interval shorter than the sampling one, which 触る never allows (L-117)", () => {
    expect(Math.min(...PUBLISH_STEPS)).toBeGreaterThanOrEqual(Math.max(...SAMPLING_STEPS));
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("Publishing Interval を 100ms");
    // 1000 ms sampled once a second, sent every 100 ms: one value a second.
    const claim = {
      samplingMs: 1000,
      queueSize: 1,
      publishingMs: 100,
      changeEveryMs: 100,
      minSamplingMs: 100,
    };
    expect(valuesInWindow(claim, 1000)).toBe(1);
    expect(publishCycles(claim, 1000).filter((x) => x.sent.length > 0)).toHaveLength(1);
    const fixed = {
      samplingMs: 100,
      queueSize: 10,
      publishingMs: 1000,
      changeEveryMs: 100,
      minSamplingMs: 100,
    };
    expect(valuesInWindow(fixed, 1000)).toBe(10);
    expect(valuesInWindow({ ...fixed, queueSize: 9 }, 1000)).toBe(9);
    for (const f of OPC_FACTS) expect(c.check.asked).toContain(f.replace(/^.*: /, ""));
    expect(opcSheetTouch()).not.toContain("Publishing Interval を 100ms");
  });
});

describe("3-9 bipnet", () => {
  const unit = read("3-9");
  const c = parseDrillContent(unit.sections);

  it("reuses 3-6's subnet and devices, with the same names, instances and addresses (L-035)", () => {
    const a = BIP_SUBNETS[0];
    expect(a?.cidr).toBe("192.0.2.0/24");
    expect(a?.devices.map((d) => [d.name, d.instance, d.ip])).toEqual(
      WHOIS_DEVICES.map((d) => [d.name, d.instance, d.ip]),
    );
    for (const s of BIP_SUBNETS)
      for (const d of s.devices) expect(ipv4Reaches(s.cidr, d.ip), d.name).toBe(true);
  });

  it("takes the 予想 answer from the engine: A, and the subnets relayed only when A has a relay", () => {
    expect(BIP_VARIANTS.map((v) => bipCounts(v).right)).toEqual([10, 9, 7]);
    for (const v of BIP_VARIANTS) {
      const k = bipCounts(v);
      expect(new Set([k.right, k.near, k.all]).size).toBe(3);
      expect(k.all).toBe(12);
    }
    expect(devicesReached(BIP_SUBNETS, ["A"], "A")).toHaveLength(7);
    expect(bipVars(BIP_VARIANTS[2] as never).answer).toContain("A には中継の機器がないので");
  });

  it("marks a task done only in the state it asks for", () => {
    const relay = (subnet: string) => ({ action: "relay", subnet });
    expect(bipSim([]).done).toEqual([]);
    expect(bipSim([{ action: "whois" }]).done).toEqual(["none"]);
    expect(bipSim([relay("A"), { action: "whois" }]).done).toEqual(["aonly"]);
    expect(bipSim([relay("A"), relay("B"), { action: "whois" }]).done).toEqual(["ab"]);
    expect(bipSim([relay("A"), relay("B"), relay("C"), { action: "whois" }]).done).toEqual([]);
    expect(bipSim([relay("A"), { action: "direct" }]).done).toEqual([]);
    expect(bipSim([{ action: "direct" }]).done).toEqual(["direct"]);
    expect(bipSim([relay("A"), relay("A")]).relays).toEqual([]);
    expect(bipSim([relay("Z")]).relays).toEqual([]);
    expect(unicastTarget(BIP_SUBNETS, DIRECT.ip)?.name).toBe("AHU-61");
  });

  it("asks the 確認 about a targeted Who-Is and ping, which 触る never shows (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("6101〜6101");
    expect(targetedWhoIsReaches(BIP_SUBNETS, CHECK_RELAYS, "A", 6101)).toBe(false);
    expect(targetedWhoIsReaches(BIP_SUBNETS, CHECK_RELAYS, "A", 7101)).toBe(false);
    // The 確認's layout is none of the 予想's versions and none of the 触る tasks' layouts (L-117).
    const key = (r: readonly string[]) => [...r].sort().join();
    for (const v of BIP_VARIANTS) expect(key(CHECK_RELAYS)).not.toBe(key(v.relays));
    for (const r of TASK_RELAYS) expect(key(CHECK_RELAYS)).not.toBe(key(r));
    const tasks = ["none", "aonly", "ab"] as const;
    tasks.forEach((k, i) => {
      const acts = [
        ...(TASK_RELAYS[i] ?? []).map((subnet) => ({ action: "relay", subnet })),
        { action: "whois" },
      ];
      expect(bipSim(acts).done).toEqual([k]);
    });
    expect(BIP_FACTS.join(" ")).toContain("198.51.100.0/24 にだけある");
    // The product's way of sending is in the question, not only in the 解説.
    expect(c.check.asked).toContain("宛先を決めずに放送して探す");
    const sheet = bipSheetTouch();
    expect(sheet).not.toContain("6101〜6101");
    expect(sheet).not.toContain("device_addresses");
    for (const f of BIP_FACTS) expect(f.length).toBeGreaterThan(0);
    expect(c.check.asked).toContain("198.51.100.0/24 にだけあり");
  });
});
