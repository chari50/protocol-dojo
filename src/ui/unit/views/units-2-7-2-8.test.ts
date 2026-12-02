import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { TERM_COMPANY_KNOWN } from "../../../content/term-company";
import { findTerm, glossary } from "../../../core/glossary";
import {
  deliver,
  expiryGap,
  giveUpAt,
  INFORM_DEFAULT,
  lastSendAt,
  maxSends,
  resubRun,
  silenceAfterRestart,
  subscribeTimes,
  worstSilence,
} from "../../../engine";
import { getUnitView } from "../registry";
import { COMPARE_CARDS } from "./compare-variants";
import { parseDrillContent } from "./drill/content";
import {
  TASKS as IN_TASKS,
  INFORM_DONE,
  INFORM_PRODUCT,
  INFORM_VARIANTS,
  INFORM_WORDS,
  informSheetStage,
  informSheetTouch,
  informSim,
  informVars,
  predictNumbers,
  predictRun,
  runNote,
  TOUCH_SETTING,
  touchRun,
} from "./inform-variants";
import {
  CHECK_LIFETIME_S,
  RENEWS,
  RESUB_DONE,
  RESUB_PRODUCT,
  RESUB_VARIANTS,
  RESUB_WORDS,
  TASKS as RS_TASKS,
  resubNote,
  touchRun as resubRunOf,
  resubSheetStage,
  resubSheetTouch,
  resubSim,
  resubVars,
  TOUCH_CHANGES,
  TOUCH_END,
  TOUCH_RESTART,
} from "./resub-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 2-7 (inform) and 2-8 (resub). */

const unitsDir = new URL("../../../../content/units/", import.meta.url);
const read = (id: string) => parseUnit(`${id}.md`, readFileSync(new URL(`${id}.md`, unitsDir), "utf8"));
const conceptsText = readFileSync(new URL("../../../../content/concepts.json", import.meta.url), "utf8");

const UNITS = [
  {
    id: "2-7",
    sim: "inform",
    variants: INFORM_VARIANTS,
    vars: (v: unknown) => informVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => informSheetStage(v as never, step),
    done: INFORM_DONE,
    product: INFORM_PRODUCT,
    words: INFORM_WORDS,
    taskLabels: IN_TASKS.map((t) => t.label),
    parts: ["Inform", "inform"],
  },
  {
    id: "2-8",
    sim: "resub",
    variants: RESUB_VARIANTS,
    vars: (v: unknown) => resubVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => resubSheetStage(v as never, step),
    done: RESUB_DONE,
    product: RESUB_PRODUCT,
    words: RESUB_WORDS,
    taskLabels: RS_TASKS.map((t) => t.label),
    parts: ["Lifetime", "lifetime", "ライフタイム"],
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

describe.each(UNITS)(
  "unit $id",
  ({ id, sim, variants, vars, stage, done, product, words, taskLabels, parts }) => {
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
      expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
      expect(variants.filter((v) => v.holdout)).toHaveLength(1);
      expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
      expect(Object.keys(TERM_COMPANY_KNOWN)).not.toContain(id);
    });

    it("asks a 予想 whose answer differs between versions, not given away by the title, goal or can_do", () => {
      expect(c.predict.options.at(-1)?.text).toBe("わからない");
      const answers = variants.map((v) =>
        fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)),
      );
      expect(new Set(answers).size).toBeGreaterThan(1);
      for (const v of variants) {
        const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
        expect(new Set(opts).size).toBe(opts.length);
        for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
        expect([...fill(c.predict.question, vars(v))].length).toBeLessThanOrEqual(40);
        expect(fill(c.predict.answer, vars(v))).not.toMatch(/\{\w+\}/);
      }
      for (const t of [unit.title, unit.goal, unit.can_do]) {
        expect(t).not.toMatch(/\d+\s*[件日]/);
        expect(t).not.toContain("届かない");
        expect(t).not.toContain("消える");
      }
    });

    it("has a 確認 with one wrong claim, no absolute words or lone reason on it, and both whole answers", () => {
      const wrong = c.check.statements.filter((s) => s.correct);
      expect(wrong).toHaveLength(1);
      for (const w of ABSOLUTE) expect(wrong[0]?.text, w).not.toContain(w);
      const right = c.check.statements.filter((s) => !s.correct);
      for (const r of REASONS)
        if (wrong[0]?.text.includes(r)) expect(right.some((s) => s.text.includes(r), r)).toBe(true);
      expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
      expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
      expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
    });

    it("keeps the term word off 予想・触る・figures and uses it once, in a list with its distractors (L-055・L-358)", () => {
      const term = findTerm(unit.term_id);
      expect(c.term.word).toBe(term?.word.ja);
      expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
      expect(c.term.name.startsWith(`これを ${c.term.word} と呼びます。`)).toBe(true);
      expect(touch).not.toBe("");
      for (const w of parts) {
        for (const text of [
          touch,
          done,
          c.term.question,
          unit.title,
          unit.goal,
          unit.can_do,
          c.touch.instruction,
          unit.sections.問い ?? "",
          c.check.fix,
          c.check.asked,
          ...c.check.statements.map((s) => s.text),
        ])
          expect(text, w).not.toContain(w);
        for (const v of variants) {
          for (const x of Object.values(vars(v))) expect(x, w).not.toContain(w);
          for (const step of ["predict", "check"] as const) expect(stage(v, step)).not.toContain(w);
        }
      }
      const check = unit.sections.確認 ?? "";
      expect(check.split(c.term.word).length - 1).toBe(1);
      const wrongs = c.term.choices.filter((x) => x !== c.term.word);
      const line = c.check.explain.split("。").find((s) => s.includes(c.term.word)) ?? "";
      for (const d of wrongs) expect(line, d).toContain(d);
      expect(line).toMatch(new RegExp(`・${c.term.word}・|${c.term.word}・|・${c.term.word}`));
      // L-157・L-307: the distractors are defined nowhere — no glossary word, not in concepts.json,
      // not on 触る, and in no other unit's text.
      const others = readdirSync(unitsDir)
        .filter((f) => f.endsWith(".md") && f !== `${id}.md`)
        .map((f) => readFileSync(new URL(f, unitsDir), "utf8"))
        .join("\n");
      for (const d of wrongs) {
        expect(
          glossary.map((e) => e.word.ja),
          d,
        ).not.toContain(d);
        expect(conceptsText, d).not.toContain(d);
        expect(touch, d).not.toContain(d);
        expect(done, d).not.toContain(d);
        expect(product, d).not.toContain(d);
        expect(others, d).not.toMatch(new RegExp(`${d}(?![a-z])`));
        expect(check.split(d).length - 1, d).toBe(1);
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
      for (const cid of [...(unit.teaches ?? []), ...(unit.deepens ?? []), ...(unit.requires ?? [])]) {
        const x = concepts.find((k) => k.id === cid);
        for (const w of parts) {
          expect(x?.name).not.toContain(w);
          expect(x?.short).not.toContain(w);
          expect(JSON.stringify(x?.aliases ?? {})).not.toContain(w);
          expect(JSON.stringify(x?.match ?? [])).not.toContain(w);
        }
      }
      // Earlier units and earlier glossary entries no longer name the word next to its meaning.
      const earlier = ["2-1", "2-2", "2-3", "2-4", "2-5", "2-6"].map((u) => read(u));
      for (const u of earlier)
        for (const s of ["問い", "触る", "確認", "用語"] as const)
          for (const w of parts)
            expect((u.sections[s] ?? "").replace(/\{\w+\}/g, ""), `${u.id} ${s} ${w}`).not.toContain(w);
      for (const e of glossary.filter((g) => g.id !== unit.term_id && g.theme <= 2))
        for (const w of parts) expect(JSON.stringify(e), `${e.id} ${w}`).not.toContain(w);
    });

    it("never calls a notification a 返事 (L-044)", () => {
      const all = [...Object.values(unit.sections), done, touch, product].join("\n");
      expect(all).not.toMatch(/(通知|Trap|知らせ)の返事/);
    });

    it("keeps the words before the notes on the touch sheet", () => {
      const cut = touch.indexOf("ためしたあとに出る文");
      expect(cut).toBeGreaterThan(0);
      for (const [w] of words) expect(touch.indexOf(w)).toBeLessThan(cut);
      for (const l of taskLabels) expect(touch.indexOf(l)).toBeLessThan(cut);
      expect(touch.lastIndexOf(done)).toBeGreaterThan(cut);
    });
  },
);

describe("2-7 inform", () => {
  const unit = read("2-7");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 from the engine: sends until the receiver is back and answers", () => {
    expect(INFORM_VARIANTS.map((v) => predictNumbers(v).right)).toEqual([4, 6, 5]);
    for (const v of INFORM_VARIANTS) {
      const n = predictNumbers(v);
      const run = predictRun(v);
      expect(n.w1).toBe(n.right - 1);
      expect(n.lim).toBe(v.setting.retries);
      expect(n.max).toBe(maxSends(v.setting));
      // The receiver answers before the retries run out, so counting every retry is wrong.
      expect(n.right).toBeLessThan(n.lim);
      expect(run.acked).toBe(true);
      expect(run.attempts.at(-1)?.t).toBeGreaterThanOrEqual(v.downTo);
      expect(run.attempts.at(-2)?.t ?? 0).toBeLessThan(v.downTo);
      // The deciding rule (the wait, the retries, what is counted) is on the figure (L-165).
      const fig = informSheetStage(v, "predict");
      expect(fig).toContain(`返事を${v.setting.timeoutS}秒待ち`);
      expect(fig).toContain(`送り直しは${v.setting.retries}回まで`);
      expect(fig).toContain("最初の1回も、届いた回も数える");
      // The answer is no number the figure shows, so copying a number fails (L-268).
      const shown = [v.first, v.setting.timeoutS, v.setting.retries, n.max, n.lim, v.downTo];
      expect(shown).not.toContain(n.right);
      const figNumbers = (fig.match(/\d+/g) ?? []).map(Number);
      expect(figNumbers).not.toContain(n.right);
      // Every option is a different number, and the limit and the most sends are decoys.
      const vars = informVars(v);
      const opts = [1, n.w1, n.right, n.lim, n.max];
      expect(new Set(opts).size).toBe(opts.length);
      expect([vars.lim, vars.max]).toEqual([String(n.lim), String(n.max)]);
      expect(fig).toContain(`最初の1回と合わせて${n.max}回まで`);
      // 2-6's 予想 answers (3・1・3 回) are not reused (L-300).
      expect([1, 3]).not.toContain(n.right);
    }
  });

  it("shows only losses on the way on 触る, with a setting no 予想 version uses (L-143・L-306)", () => {
    for (const v of INFORM_VARIANTS) expect(v.setting).not.toEqual(TOUCH_SETTING);
    expect(touchRun("trap", "send").received).toBe(0);
    expect(touchRun("inform", "send").received).toBe(1);
    expect(touchRun("inform", "reply").received).toBe(2);
    expect(touchRun("trap", "reply").received).toBe(1);
    expect(runNote("inform", "reply")).toContain("2回届きました");
    // A duplicate can be told apart by its number; nothing says it must be dropped (RFC 3416 §2.2).
    expect(runNote("inform", "reply")).toContain("受け手は番号で見分けられます。");
    expect(runNote("inform", "reply")).not.toContain("捨て");
    expect(runNote("inform", "reply")).not.toContain("必ず");
    const sim = informSim([
      { action: "form", to: "trap" },
      { action: "lose", to: "send" },
      { action: "form", to: "inform" },
      { action: "lose", to: "reply" },
    ]);
    expect(sim.done).toBe(true);
    expect(informSim([{ action: "form", to: "inform" }]).done).toBe(false);
    const sheet = informSheetTouch();
    expect(sheet).not.toContain("30分");
    expect(sheet).not.toContain("止めて");
  });

  it("asks the 確認 about a notice 1 minute before the receiver is back, with the SNMP-TARGET-MIB defaults", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("戻る1分前に出た通知は、戻ったあとに届きます");
    // Unambiguously false: a notice 60 s before the return is never answered (last send 15 s before).
    expect(deliver("inform", 0, INFORM_DEFAULT, { down: [0, 60] }).acked).toBe(false);
    expect(deliver("inform", 0, INFORM_DEFAULT, { down: [0, 45] }).acked).toBe(true);
    expect(c.check.asked).toContain("返事を15秒待ち、送り直しは3回まで");
    expect(INFORM_DEFAULT).toEqual({ timeoutS: 15, retries: 3 });
    expect(c.check.explain).toContain(
      `${maxSends(INFORM_DEFAULT)}回、最後は最初から${lastSendAt(0, INFORM_DEFAULT)}秒後に送り`,
    );
    // The give-up time ends the wait for an answer, not the sending (the last send is at 45 s).
    expect(c.check.explain).toContain(`${giveUpAt(0, INFORM_DEFAULT)}秒で返事を待つのをやめます`);
    expect(c.check.explain).not.toContain("送るのをやめます");
    expect(c.check.explain).toContain(`戻る${60 - lastSendAt(0, INFORM_DEFAULT)}秒前なので、届きません`);
    expect(c.check.explain).toContain(`戻る${lastSendAt(0, INFORM_DEFAULT)}秒前から後`);
    expect(c.check.fix).toContain(`戻る${lastSendAt(0, INFORM_DEFAULT)}秒前から後`);
    expect(c.check.statements.some((s) => !s.correct && s.text.includes("戻ったら"))).toBe(true);
  });

  it("drops the word and its meaning from 2-3 and 2-4 (the 用語 of 2-7)", () => {
    for (const card of COMPARE_CARDS) {
      expect(card.text).not.toContain("Inform");
      expect(card.note).not.toContain("Inform");
    }
  });
});

describe("2-8 resub", () => {
  const unit = read("2-8");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 from the engine: a change between the restart and the next subscribe is missed", () => {
    expect(RESUB_VARIANTS.map((v) => resubVars(v).right)).toEqual(["届かない", "届く", "届かない"]);
    for (const v of RESUB_VARIANTS) {
      const fig = resubSheetStage(v, "predict");
      expect(fig).toContain("再起動すると、購読の記録を持ち越さない");
      expect(fig).toContain(`${v.renew}分ごとに購読し直す`);
      expect(v.restart % v.renew).not.toBe(0);
    }
  });

  it("shows silences from the engine on 触る, in a scene the 予想 does not use", () => {
    for (const v of RESUB_VARIANTS) expect(v.restart).not.toBe(TOUCH_RESTART);
    expect(silenceAfterRestart(50, TOUCH_RESTART)).toBe(22);
    expect(silenceAfterRestart(20, TOUCH_RESTART)).toBe(12);
    expect(resubRunOf(50, true).missed).toEqual([35, 45]);
    expect(resubRunOf(20, true).missed).toEqual([35]);
    expect(resubRunOf(20, false).missed).toEqual([]);
    // The silence counts from the restart and names the last notice before it.
    expect(resubNote(50, true)).toContain(
      "9:28 の再起動から、購読し直した 9:50 まで 22分、購読が消えていました",
    );
    expect(resubNote(50, true)).toContain("最後に届いた通知は 9:25 の変化です");
    const sim = resubSim([
      { action: "restart", to: true },
      { action: "renew", to: 20 },
      { action: "restart", to: false },
    ]);
    expect(sim.done).toBe(true);
    expect(resubSim([{ action: "restart", to: true }]).done).toBe(false);
  });

  it("never puts a change on a subscribe or the restart on 触る (L-269)", () => {
    for (const r of RENEWS) {
      const subs = subscribeTimes(r, TOUCH_END);
      for (const t of TOUCH_CHANGES) expect(subs).not.toContain(t);
      expect(subs).not.toContain(TOUCH_RESTART);
    }
    expect(TOUCH_CHANGES).not.toContain(TOUCH_RESTART);
    expect(() =>
      resubRun({ renewMin: 20, lifetimeMin: 60, restartAt: 25, changes: [20], endMin: 60 }),
    ).toThrow();
  });

  it("asks the 確認 about renewing after the lifetime, which 触る never shows (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("40分ごと");
    const sheet = resubSheetTouch();
    expect(sheet).not.toContain("40分ごと");
    expect(sheet).not.toContain("30分以内");
    // Other numbers than 2-4's 確認 (3600 s, every 50 minutes).
    expect(c.check.asked).toContain(`期限は ${CHECK_LIFETIME_S}秒`);
    expect(CHECK_LIFETIME_S).not.toBe(3600);
    expect(c.check.explain).not.toContain("50分");
    expect(c.check.explain).toContain(`毎回${expiryGap(40, CHECK_LIFETIME_S / 60)}分`);
    expect(c.check.explain).toContain(`長いと${worstSilence(40)}分`);
    expect(c.check.explain).toContain(`長くても${worstSilence(25)}分`);
    // Update_Interval is in hundredths of a second: never call these 秒数の項目.
    expect(c.check.explain).not.toContain("秒数の項目");
    expect(c.check.explain).toContain("期限を付けない購読ができる機器もあります");
  });
});
