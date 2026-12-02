import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import type { ReviewItem } from "../../../core/progress/review";
import {
  connectTo,
  effectiveMode,
  findByMarkers,
  findByName,
  parseMarkers,
  SEM_PREDICT_POINTS,
  SEM_TOUCH_POINTS,
} from "../../../engine";
import { reviewQuestion } from "../../review/questions";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  MODE_NONE_NOTE,
  OPC_DONE,
  OPC_PRODUCT,
  OPC_TERM_MAP,
  OPC_VARIANTS,
  OPC_WORDS,
  predictLines as opcPredictLines,
  opcSheetStage,
  opcSheetTouch,
  opcTouch,
  opcVars,
  readLines,
} from "./opcsec-variants";
import {
  DISCHARGE_SET,
  RETURN_SET,
  CHECK_LINES as SEM_CHECK_LINES,
  SEM_DONE,
  SEM_PRODUCT,
  SEM_VARIANTS,
  SEM_WORDS,
  searchLines,
  predictCounts as semCounts,
  predictLines as semPredictLines,
  semSheetStage,
  semSheetTouch,
  semTouch,
  semVars,
} from "./semtags-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 7-7 (semtags) and 8-8 (opcsec). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "7-7",
    sim: "semtags",
    required: false,
    variants: SEM_VARIANTS,
    vars: (v: unknown) => semVars(v as never),
    figure: (_v: unknown) => semPredictLines(),
    done: SEM_DONE,
    // The product's column name translates into the word (L-290).
    parts: ["意味モデル", "semantic", "Semantic", "意味"],
    // 予想 answers of the unit before it (7-6 on its branch: 200・80・180), L-300.
    before: ["200", "80", "180"],
  },
  {
    id: "8-8",
    sim: "opcsec",
    required: true,
    variants: OPC_VARIANTS,
    vars: (v: unknown) => opcVars(v as never),
    figure: (v: unknown) => opcPredictLines(v as never),
    done: OPC_DONE,
    parts: [
      "セキュリティポリシー",
      "SecurityPolicy",
      "security_policy",
      "Security Policy",
      "security policy",
    ],
    // 予想 answers of 8-6 (on its branch: 5・8・6), L-300.
    before: ["5", "8", "6"],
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
const ANSWERED_BEFORE = glossary.map((e) => e.word.ja);
const numbersIn = (text: string) => [...text.matchAll(/\d+/g)].map((m) => m[0]);

describe.each(UNITS)("unit $id", ({ id, sim, required, variants, vars, figure, done, parts, before }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("keeps the term word out of the 確認 question and the cards shown before it (L-187・L-315)", () => {
    expect(checkTermInAsked(unit.sections.用語, unit.sections.確認)).toEqual([]);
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
  });

  it("keeps the term word out of the mentor note, the taught concept and the sources (L-213・L-257・L-363)", () => {
    const word = findTerm(unit.term_id ?? "")?.word.ja ?? "";
    expect(word).not.toBe("");
    for (const w of parts) expect((unit.mentor_note ?? "").toLowerCase(), w).not.toContain(w.toLowerCase());
    for (const t of unit.teaches ?? []) {
      const k = concepts.find((x) => x.id === t);
      for (const w of parts) {
        expect(k?.name, w).not.toContain(w);
        expect(k?.short, w).not.toContain(w);
        expect(JSON.stringify(k?.aliases ?? {}), w).not.toContain(w);
      }
    }
    for (const cl of unit.claims) for (const w of parts) expect(cl.source, w).not.toContain(w);
    expect([...(unit.mentor_note ?? "")].length).toBeLessThanOrEqual(200);
  });

  it("is a deep unit with its view, sheet texts and one holdout", () => {
    expect(unit.level).toBe("deep");
    expect(unit.required).toBe(required);
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(view?.sheetAfterTerm).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between versions, from every number on the figure and the unit before (L-268・L-300・L-332)", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const answers = variants.map((v) => fill(right, vars(v)));
    expect(new Set(answers).size).toBe(answers.length);
    for (const v of variants) {
      const x = vars(v);
      const opts = c.predict.options.map((o) => fill(o.text, x));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) {
        expect(o).not.toMatch(/\{\w+\}/);
        for (const r of REASONS) expect(o).not.toContain(r);
      }
      const q = fill(c.predict.question, x);
      expect([...q].length, q).toBeLessThanOrEqual(40);
      const answer = fill(c.predict.answer, x);
      expect(answer).not.toMatch(/\{\w+\}/);
      expect(answer.startsWith(`${x.right}`)).toBe(true);
      for (const sentence of answer.split("。").filter((t) => t !== ""))
        expect(sentence, v.id).toMatch(/(です|ます|ません|ましょう)$/);
      const shown = [...numbersIn(figure(v).join(" ")), ...numbersIn(q)];
      expect(shown, v.id).not.toContain(x.right);
      expect(before, v.id).not.toContain(x.right);
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(text).not.toMatch(new RegExp(`(?<![\\w\\d])${x.right}(?![\\w\\d])`));
    }
  });

  it("has a 確認 whose wrong claim has no absolute words or lone reason, a correct claim with one, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    for (const r of REASONS) {
      const n = c.check.statements.filter((s) => s.text.includes(r)).length;
      expect(n === 0 || n >= 2, r).toBe(true);
    }
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("keeps can_do and できること off the 確認's answer (L-007・L-178)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    const core = wrong.replace(/。$/, "").slice(0, 8);
    expect(unit.can_do).not.toContain(core);
    expect(c.term.canDo).not.toContain(core);
  });

  it("names the term after the pick, uses the word once in the 確認 beside a distractor, and never on 触る (L-055・L-166・L-358)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(touch).not.toBe("");
    for (const w of parts) {
      expect(touch, w).not.toContain(w);
      expect(done, w).not.toContain(w);
      expect(unit.title).not.toContain(w);
      expect(unit.goal).not.toContain(w);
      expect(unit.can_do).not.toContain(w);
      expect(c.predict.question).not.toContain(w);
      expect(c.predict.answer).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      expect(c.term.question).not.toContain(w);
      for (const v of variants) for (const x of Object.values(vars(v))) expect(x).not.toContain(w);
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
      for (const st of ["predict", "check"] as const)
        expect(getUnitView(sim)?.sheetStage?.(unit, [], st)).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    // The one sentence with the word lists every distractor and a fourth word, in one role (L-358).
    const sentence = c.check.explain.split("。").find((s) => s.includes(c.term.word)) ?? "";
    for (const d of wrongs) expect(sentence, d).toContain(d);
    expect(sentence.split("・").length).toBeGreaterThanOrEqual(4);
    // The sentence just before it does not restate the term's meaning (L-358).
    const sentences = c.check.explain.split("。");
    const prev = sentences[sentences.findIndex((s) => s.includes(c.term.word)) - 1] ?? "";
    expect(prev).not.toContain("印で探");
    for (const d of wrongs) {
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(ANSWERED_BEFORE, d).not.toContain(d);
      expect(d).not.toMatch(/[（(]/);
      for (const r of unit.requires ?? []) expect(concepts.find((x) => x.id === r)?.name, d).not.toContain(d);
    }
  });

  it("uses term distractors no card, term or other unit defines (L-295・L-307)", () => {
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    const dir = new URL("../../../../content/", import.meta.url);
    const primers = readdirSync(new URL("concept-primers/", dir)).map((f) =>
      readFileSync(new URL(`concept-primers/${f}`, dir), "utf8"),
    );
    const others = readdirSync(new URL("units/", dir))
      .filter((f) => f !== `${id}.md`)
      .map((f) => readFileSync(new URL(`units/${f}`, dir), "utf8"));
    for (const d of wrongs) {
      expect(JSON.stringify(concepts), d).not.toContain(d);
      expect(JSON.stringify(glossary), d).not.toContain(d);
      for (const t of primers) expect(t, d).not.toContain(d);
      for (const t of others) {
        const rest = t
          .split("\n")
          .filter((l) => l.trim() !== `- ${d}`)
          .join("\n");
        expect(rest, d).not.toContain(d);
      }
    }
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });
});

describe("7-7 semtags", () => {
  const unit = read("7-7");
  const c = parseDrillContent(unit.sections);

  it("picks a point only when it carries every marker; names are read as letters", () => {
    expect(parseMarkers(" return  air return ")).toEqual(["return", "air"]);
    expect(findByMarkers(SEM_PREDICT_POINTS, []).length).toBe(0);
    expect(findByMarkers(SEM_PREDICT_POINTS, parseMarkers(RETURN_SET)).map((p) => p.name)).toEqual([
      "AHU-1.RA-T",
      "AHU-2.TE-1",
      "北空調機 還気温度",
    ]);
    expect(findByName(SEM_PREDICT_POINTS, "RA-T").map((p) => p.name)).toEqual(["AHU-1.RA-T"]);
  });

  it("takes every 予想 number from the engine, with the rule on the figure (L-165・L-359)", () => {
    expect(SEM_VARIANTS.map((v) => semVars(v).right)).toEqual(["3", "5", "4"]);
    // Neither the number of buildings on the figure nor its rows' count is an answer (L-268・L-371).
    const answers = SEM_VARIANTS.map((v) => semVars(v).right);
    const buildings = new Set(SEM_PREDICT_POINTS.map((p) => p.site)).size;
    expect(answers).not.toContain(String(buildings));
    expect(answers).not.toContain(String(SEM_PREDICT_POINTS.length));
    // Reading the names alone (RA-T・還気温度 for return air temp) gives a different count from the markers.
    expect(
      findByName(SEM_PREDICT_POINTS, "RA-T").length + findByName(SEM_PREDICT_POINTS, "還気温度").length,
    ).not.toBe(Number(answers[0]));
    for (const v of SEM_VARIANTS) {
      const x = semVars(v);
      const n = semCounts(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(Number(x.w1)).toBeLessThan(Number(x.right));
      expect(Number(x.w2)).toBeGreaterThan(Number(x.right));
      // The answer names every point counted and one left out.
      for (const p of n.found) expect(x.answer).toContain(p.name);
      expect(n.near).toBeDefined();
      expect(x.answer).toContain(`${n.near?.name} は`);
      // Rows only: no caption or rule line, so the figure stays one line per row at 320px (L-376).
      expect(semSheetStage(v, "predict").split("\n- ").length - 1).toBe(SEM_PREDICT_POINTS.length);
    }
  });

  it("runs the 触る from the engine; its counts are not 予想 answers and it never shows the 確認's building (L-117・L-306・L-317)", () => {
    const answers = SEM_VARIANTS.map((v) => semVars(v).right);
    const both = { "AHU-1.RA-T": RETURN_SET, "AC-2.T1": RETURN_SET } as const;
    expect(searchLines("name", {})[0]).toContain("（1点）");
    expect(searchLines("markers", {})[0]).toContain("（0点）");
    expect(searchLines("markers", both)[0]).toContain("（2点）");
    expect(searchLines("markers", { ...both, "AHU-1.SA-T": DISCHARGE_SET })[0]).toContain("（2点）");
    for (const n of ["0", "1", "2"]) expect(answers).not.toContain(n);
    expect(SEM_TOUCH_POINTS).toHaveLength(3);
    const sheet = semSheetTouch();
    for (const w of ["D館", "空調3", "室温", "room air", "semantic", "tags"])
      expect(sheet, w).not.toContain(w);
    const t = semTouch([
      { action: "search", how: "name" },
      { action: "tag", point: "AHU-1.RA-T", set: RETURN_SET },
      { action: "tag", point: "AC-2.T1", set: RETURN_SET },
      { action: "search", how: "markers" },
      { action: "tag", point: "AHU-1.SA-T", set: DISCHARGE_SET },
      { action: "search", how: "markers" },
    ]);
    expect(t.all).toBe(true);
    expect(semTouch([{ action: "search", how: "markers" }]).done).toEqual([]);
    expect(semTouch([{ action: "tag", point: "AHU-1.RA-T", set: "bogus" }]).tags).toEqual({});
    // A second press takes the marker off.
    expect(
      semTouch([
        { action: "tag", point: "AHU-1.RA-T", set: RETURN_SET },
        { action: "tag", point: "AHU-1.RA-T", set: null },
      ]).tags,
    ).toEqual({});
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("空調3.RA-T");
  });

  it("puts the product's column after the term only, as the unreleased next version", () => {
    expect(SEM_PRODUCT).toContain("semantic_tags");
    expect(SEM_PRODUCT).toContain("次の版（開発中）");
    // No version number and no internal words of the product (C7).
    for (const w of ["0.9", "CHANGELOG", "schema_version"]) expect(SEM_PRODUCT).not.toContain(w);
    expect(unit.mentor_note).not.toContain("semantic");
    for (const s of c.check.statements) expect(s.text).not.toContain("facility-point-gateway");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = semSheetTouch();
    const cut = sheet.indexOf("探したあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(SEM_DONE)).toBeGreaterThan(cut);
    for (const [w] of SEM_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("8-8 opcsec", () => {
  const unit = read("8-8");
  const c = parseDrillContent(unit.sections);
  const view = getUnitView("opcsec");

  it("follows OPC 10000-2 §4.8・§5.1.10: Sign readable, SignAndEncrypt not; a listed certificate only", () => {
    expect(effectiveMode("None", "SignAndEncrypt")).toBe("None");
    expect(() => effectiveMode("Basic256Sha256", "None")).toThrow();
    expect(connectTo("Aes256_Sha256_RsaPss", "list", false)).toBe("refused");
    expect(connectTo("Aes256_Sha256_RsaPss", "any", false)).toBe("connected");
    expect(connectTo("None", "list", false)).toBe("connected");
    expect(readLines({ policy: "Basic256Sha256", mode: "Sign", peer: "real" }).join()).toContain(
      "写した人に見える値: 23.5",
    );
    expect(readLines({ policy: "Basic256Sha256", mode: "Sign", peer: "real" }).join()).toContain(
      "受け取らない",
    );
    expect(
      readLines({ policy: "Aes256_Sha256_RsaPss", mode: "SignAndEncrypt", peer: "real" }).join(),
    ).toContain("なし（中身が暗号");
    expect(readLines({ policy: "Aes256_Sha256_RsaPss", mode: "Sign", peer: "rogue" }).join()).toContain(
      "つながずに止めた",
    );
  });

  it("takes every 予想 number from the engine, with what Sign and encryption do on the figure", () => {
    expect(OPC_VARIANTS.map((v) => opcVars(v).right)).toEqual(["3", "2", "4"]);
    for (const v of OPC_VARIANTS) {
      const x = opcVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      const fig = opcSheetStage(v, "predict");
      expect(fig).toContain("暗号: 鍵を持つ相手しか読めない形");
      expect(fig).toContain("None（署名も暗号もしない）");
      // No address on the figure: its numbers would match an answer (L-332).
      expect(fig).not.toContain("192.0.2");
      expect(fig).not.toContain("Aes128_Sha256_RsaOaep ／ SignAndEncrypt");
    }
  });

  it("keeps the 確認's renewed certificate and accept-anything setting off the 触る (L-117・L-317)", () => {
    const sheet = opcSheetTouch();
    for (const w of [
      "照らさず",
      "受け入れる",
      "作り直",
      "R-1",
      "テナント",
      "security_",
      "server_certificate",
    ])
      expect(sheet, w).not.toContain(w);
    const t = opcTouch([
      { action: "read" },
      { action: "policy", policy: "Basic256Sha256" },
      { action: "mode", mode: "Sign" },
      { action: "read" },
      { action: "mode", mode: "SignAndEncrypt" },
      { action: "read" },
      { action: "peer", peer: "rogue" },
      { action: "read" },
      { action: "policy", policy: "None" },
      { action: "read" },
    ]);
    expect(t.done).toEqual(["none", "sign", "encrypt", "rogue", "noneRogue"]);
    expect(t.all).toBe(true);
    expect(opcTouch([{ action: "policy", policy: "bogus" }, { action: "read" }]).done).toEqual(["none"]);
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("照らさずに受け入れる");
  });

  it("states the product's defaults only after the term", () => {
    expect(OPC_PRODUCT).toContain("既定は none");
    expect(OPC_PRODUCT).toContain("ADR 0008");
    // The product's own behaviour, at every connection (not "the first time"), with the 触る's words (A2).
    expect(OPC_PRODUCT).toContain("この製品は、つなぐときに");
    expect(OPC_PRODUCT).not.toContain("最初");
    expect(OPC_PRODUCT).toContain("途中で写した人に値が読めます");
    expect(OPC_PRODUCT).not.toContain("セキュリティ");
    // The term map is on the card after the 用語 step only (A6).
    expect(OPC_TERM_MAP).toContain("「暗号の方式」がセキュリティポリシー");
    expect(opcSheetTouch()).not.toContain("セキュリティ");
    expect(opcSheetTouch()).toContain(MODE_NONE_NOTE);
    expect(view?.sheetAfterTerm).toBeDefined();
    expect(unit.mentor_note).not.toMatch(/security|server_certificate/i);
    for (const s of c.check.statements) expect(s.text).not.toContain("facility-point-gateway");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = opcSheetTouch();
    const cut = sheet.indexOf("読んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(OPC_DONE)).toBeGreaterThan(cut);
    for (const [w] of OPC_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("7-7・8-8 in the spaced review and 30秒 review", () => {
  const units = [read("7-7"), read("8-8")];
  const find = (id: string) => units.find((u) => u.id === id);
  const item = (unit: string, q: string, variant: string | null): ReviewItem => ({
    unit_id: unit,
    item_unit: unit,
    q,
    variant_id: variant,
    axis: "x",
    protocol: null,
    holdout: false,
    due: true,
    attempt: 0,
  });

  it("7-7 carries the 確認 figure as facts: 室温 is only there (L-398)", () => {
    const u = units[0];
    expect(u?.review_q.length).toBeGreaterThan(0);
    for (const q of u?.review_q ?? [])
      for (const v of [null, ...(u?.variants ?? []).map((x) => x.id)]) {
        const shown = reviewQuestion(item("7-7", q, v), find)?.question;
        expect(shown?.facts, q).toEqual([...SEM_CHECK_LINES]);
        expect(shown?.facts?.join(" ")).toContain("室温");
        expect(shown?.asked).not.toContain("室温");
      }
  });

  it("8-8 is decided by its question alone: the log line and who holds the certificate are in it", () => {
    expect(units[1]?.review_q.length).toBeGreaterThan(0);
    for (const q of units[1]?.review_q ?? []) {
      const shown = reviewQuestion(item("8-8", q, null), find)?.question;
      expect(shown?.asked).toContain("信用する証明書の一覧にない");
      expect(shown?.asked).toContain("R-1 の管理者が持っている");
      expect(shown?.asked).toContain("作り直された");
    }
  });
});
