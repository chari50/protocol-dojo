import { parse as parseYaml } from "yaml";
import { valuesAgree } from "../engine/calcs";
import { CALCS, type CalcFn } from "../engine/index";
import { checkConcepts } from "./concept-checks";
import {
  type Concept,
  ConceptsError,
  offeredConcepts,
  parseConcepts,
  parsePrimer,
  stepItems,
} from "./concepts";
import { ContentError, parseUnit } from "./parse";
import type { Unit } from "./schema";
import { checkTermCompany } from "./term-company";

/**
 * Content checks run by `npm run check:content` (scripts/check-content.ts) and CI.
 * Pure: give it the unit files' text, get back failures (block publishing) and
 * warnings (shown, never block). The zod schema (parseUnit) is part of it; the
 * checks below add what a schema cannot see.
 */
export interface UnitFile {
  path: string;
  source: string;
}

export interface CheckResult {
  path: string;
  /** Unit id, when the frontmatter could be read. */
  id?: string;
  failures: string[];
  warnings: string[];
}

export interface CheckOptions {
  /** Calc registry; defaults to the engine's CALCS. Tests pass their own. */
  calcs?: Readonly<Record<string, CalcFn>>;
  /**
   * content/concepts.json as read (unvalidated). When given, the concept checks of
   * curriculum 0-3 段階0 run too (see checkConcepts) and their result for the file
   * itself is added under CONCEPTS_PATH.
   */
  concepts?: unknown;
  /** Primer files that exist, as "concept-primers/<id>.md". Needed with `concepts`. */
  primers?: ReadonlySet<string>;
  /** Primer bodies by path ("concept-primers/<id>.md"), for the term-leak check (L-315). */
  primerTexts?: ReadonlyMap<string, string>;
}

export const CONCEPTS_PATH = "content/concepts.json";

/** A question (first line of 問い) longer than this gets a warning. */
export const MAX_QUESTION_CHARS = 40;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

/** Check every unit. Units are checked in course order so "new abbreviation" means new to the learner. */
export function checkUnits(files: readonly UnitFile[], options: CheckOptions = {}): CheckResult[] {
  const calcs = options.calcs ?? CALCS;
  const seen = new Set<string>();
  const ordered = files
    .map((f) => ({ f, id: rawId(f.source) }))
    .sort((a, b) => unitOrder(a.id) - unitOrder(b.id) || a.f.path.localeCompare(b.f.path));
  const results = ordered.map(({ f }) => checkUnit(f, { calcs, seenAbbreviations: seen }));
  if (options.concepts === undefined) return results;

  const parsed: Unit[] = [];
  for (const { f } of ordered) {
    try {
      parsed.push(parseUnit(f.path, f.source));
    } catch {
      // already reported by checkUnit
    }
  }
  const global: CheckResult = { path: CONCEPTS_PATH, failures: [], warnings: [] };
  let list: Concept[] = [];
  try {
    list = parseConcepts(options.concepts);
  } catch (e) {
    if (!(e instanceof ConceptsError)) throw e;
    global.failures.push(...e.message.split("\n").map((l) => `書式: ${l}`));
  }
  if (!global.failures.length) {
    const out = checkConcepts(parsed, list, options.primers ?? new Set());
    global.failures.push(...out.failures);
    global.warnings.push(...out.warnings);
    for (const r of results) {
      const u = r.id ? out.units.get(r.id) : undefined;
      if (u) {
        r.failures.push(...u.failures);
        r.warnings.push(...u.warnings);
      }
      const unit = parsed.find((x) => x.id === r.id);
      if (unit) r.failures.push(...checkTermInConcepts(unit, list, options.primerTexts ?? new Map()));
    }
  }
  return [...results, global];
}

export interface UnitContext {
  calcs: Readonly<Record<string, CalcFn>>;
  /** Abbreviations used by earlier units. Updated with this unit's abbreviations. */
  seenAbbreviations: Set<string>;
}

export function checkUnit(file: UnitFile, ctx: UnitContext): CheckResult {
  const result: CheckResult = { path: file.path, failures: [], warnings: [] };
  const data = rawFrontmatter(file.source);
  if (data && typeof data.id === "string") result.id = data.id;

  // 1. Required fields, with messages a unit author can act on.
  const reported = new Set<string>();
  if (data) checkRequired(data, result.failures, reported);

  // 2. The schema and section order. Drop schema lines already explained above.
  let unit: Unit | undefined;
  try {
    unit = parseUnit(file.path, file.source);
  } catch (e) {
    if (!(e instanceof ContentError)) throw e;
    const body = e.message.startsWith(`${file.path}: `) ? e.message.slice(file.path.length + 2) : e.message;
    for (const line of body.split("\n")) {
      const key = line.split(": ")[0] ?? "";
      if (line && !reported.has(key)) result.failures.push(`書式: ${line}`);
    }
  }

  // 3. Addresses that must not appear anywhere in the file.
  result.failures.push(...findAddresses(file.source));

  if (!unit) return result;

  // 4. Stated numbers must agree with the engine.
  checkComputed(unit, ctx.calcs, result);

  // 5. The 用語 step must not show the answer above its chips.
  result.failures.push(...checkTermSection(unit.sections.用語));
  result.failures.push(...checkTermInAsked(unit.sections.用語, unit.sections.確認));
  result.warnings.push(...checkTermInChoices(unit.sections.用語, unit.sections.確認));

  // 6. Warnings: shape of a 5-minute unit.
  checkShape(unit, ctx.seenAbbreviations, result.warnings);

  // 7. Warnings: answer cues (an absolute word in the answer, the 予想 answer in the goal).
  result.warnings.push(...checkAnswerCues(unit));
  const reason = reasonCue(unit.sections.確認);
  if (reason) result.warnings.push(reason);

  // 8. L-358: before the 用語 step, the answer only next to its distractors.
  const company = checkTermCompany(unit.id, unit.sections);
  result.failures.push(...company.failures);
  result.warnings.push(...company.warnings);
  return result;
}

// ---------------------------------------------------------------- required fields

const REQUIRED_TEXT: readonly [key: string, label: string, how: string][] = [
  ["goal", "goal（この5分で学ぶこと）", "1文で書いてください"],
  ["can_do", "can_do（到達の目安）", "1文で書いてください"],
  [
    "claim_noun",
    "claim_noun（確認の問いで誤りを呼ぶ名前: 説明・手順・対応・設定など）",
    "どれか1つを書いてください",
  ],
];

function isBlank(v: unknown): boolean {
  return typeof v !== "string" || v.trim() === "";
}

function checkRequired(data: Record<string, unknown>, failures: string[], reported: Set<string>): void {
  for (const [key, label, how] of REQUIRED_TEXT) {
    if (isBlank(data[key])) {
      failures.push(`${label} がありません。frontmatter に${how}。`);
      reported.add(key);
    }
  }
  const claims = data.claims;
  if (!Array.isArray(claims) || claims.length === 0) {
    failures.push("claims（説明の根拠）がありません。1件以上、source と excerpt を付けて書いてください。");
    reported.add("claims");
    return;
  }
  claims.forEach((c: unknown, i) => {
    const item = c && typeof c === "object" ? (c as Record<string, unknown>) : {};
    if (isBlank(item.source)) {
      failures.push(`claims の ${i + 1} 件目に source（出典: 文書名・節番号・URL）がありません。`);
      reported.add(`claims.${i}.source`);
    }
    if (isBlank(item.excerpt)) {
      failures.push(`claims の ${i + 1} 件目に excerpt（根拠になる短い引用か要約）がありません。`);
      reported.add(`claims.${i}.excerpt`);
    }
    if (item !== c) reported.add(`claims.${i}`);
  });
}

// ---------------------------------------------------------------- addresses

/**
 * IPv4 addresses must come from ranges reserved for examples, so a unit never
 * shows a real site's address and never teaches an address that could clash
 * with a real network:
 *   192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 (RFC 5737, for documentation)
 *   127.0.0.0/8 (loopback, this machine only)
 * Everything else fails by default, including private ranges such as
 * 10.0.0.0/8 and 192.168.0.0/16: those are what real buildings use, so an
 * address copied from field notes would look harmless there.
 * Contiguous subnet masks (255.255.255.0, 0.0.0.0, ...) are not addresses and are allowed.
 */
const ALLOWED_V4: readonly [prefix: number, bits: number][] = [
  [ipToInt([192, 0, 2, 0]), 24],
  [ipToInt([198, 51, 100, 0]), 24],
  [ipToInt([203, 0, 113, 0]), 24],
  [ipToInt([127, 0, 0, 0]), 8],
];

// Not part of a longer dotted number or word (version "v1.2.3.4", section "§4.2.1.3").
const IPV4 = /(?<![\w§]|\d\.)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?!\w|\.\d)/g;
// 00:1A:2B:3C:4D:5E or 00-1A-2B-3C-4D-5E, and the dotted form 001a.2b3c.4d5e.
const MAC_COLON =
  /(?<![0-9A-Fa-f:-])[0-9A-Fa-f]{2}([:-])[0-9A-Fa-f]{2}(?:\1[0-9A-Fa-f]{2}){4}(?![0-9A-Fa-f:-])/g;
const MAC_DOTTED = /(?<![0-9A-Fa-f.])[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}(?![0-9A-Fa-f.])/g;

function ipToInt(o: readonly number[]): number {
  return (((o[0] ?? 0) << 24) | ((o[1] ?? 0) << 16) | ((o[2] ?? 0) << 8) | (o[3] ?? 0)) >>> 0;
}

function isNetmask(n: number): boolean {
  const inverted = ~n >>> 0;
  return (inverted & (inverted + 1)) === 0;
}

export function isAllowedIpv4(octets: readonly number[]): boolean {
  const n = ipToInt(octets);
  if (isNetmask(n)) return true;
  return ALLOWED_V4.some(([prefix, bits]) => n >>> (32 - bits) === prefix >>> (32 - bits));
}

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

export function findAddresses(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(IPV4)) {
    const octets = m.slice(1, 5).map(Number);
    if (octets.some((o) => o > 255)) continue;
    if (isAllowedIpv4(octets)) continue;
    out.push(
      `${lineOf(source, m.index)}行目: IPv4 アドレス ${m[0]} は使えません。例には 192.0.2.0/24・198.51.100.0/24・203.0.113.0/24（文書用）か 127.0.0.0/8 を使ってください。`,
    );
  }
  for (const re of [MAC_COLON, MAC_DOTTED]) {
    for (const m of source.matchAll(re)) {
      out.push(
        `${lineOf(source, m.index)}行目: MAC アドレス ${m[0]} は書かないでください（実機の識別子になるため、例でも使いません）。`,
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------- computed numbers

function checkComputed(unit: Unit, calcs: Readonly<Record<string, CalcFn>>, result: CheckResult): void {
  (unit.computed ?? []).forEach((c, i) => {
    const where = `computed の ${i + 1} 件目（calc: ${c.calc}）`;
    const fn = Object.hasOwn(calcs, c.calc) ? calcs[c.calc] : undefined;
    if (!fn) {
      result.warnings.push(`${where}: この計算はまだ src/engine の CALCS にないため、未確認です。`);
      return;
    }
    let actual: number | string;
    try {
      actual = fn(c.input);
    } catch (e) {
      result.failures.push(`${where}: 計算エンジンが input を受け付けません（${(e as Error).message}）。`);
      return;
    }
    if (!valuesAgree(actual, c.shown, c.tolerance)) {
      result.failures.push(
        `${where}: 教材の値 ${c.shown} が計算エンジンの結果 ${actual} と合いません（input: ${JSON.stringify(c.input)}）。`,
      );
    }
  });
}

// ---------------------------------------------------------------- warnings

const URL_RE = /https?:\/\/\S+/g;
// Two or more capitals, optionally with digits: "BACnet" no, "OID" yes, "IEEE754" yes.
const ABBR = /(?<![A-Za-z0-9_])(?=(?:[0-9]*[A-Z]){2})[A-Z][A-Z0-9]*(?![A-Za-z0-9_])/g;

export function abbreviationsIn(text: string): Set<string> {
  return new Set(text.replace(URL_RE, " ").match(ABBR) ?? []);
}

function checkShape(unit: Unit, seen: Set<string>, warnings: string[]): void {
  const question =
    unit.sections.問い
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l !== "") ?? "";
  const len = [...question].length;
  if (len > MAX_QUESTION_CHARS) {
    warnings.push(`問いの1行目が ${len} 字です。${MAX_QUESTION_CHARS} 字以内にしてください。`);
  }

  if (unit.knobs && unit.knobs.length > 1) {
    warnings.push(
      `つまみ（knobs）が ${unit.knobs.length} 個あります。1単元で動かすつまみは1つにしてください。`,
    );
  }

  const text = [unit.title, unit.goal, unit.can_do, ...Object.values(unit.sections)].join("\n");
  const fresh = [...abbreviationsIn(text)].filter((a) => !seen.has(a));
  if (fresh.length > 1) {
    warnings.push(
      `新しい略語が ${fresh.length} 個あります（${fresh.join("・")}）。1単元で新しく出す略語は1つまでにしてください。`,
    );
  }
  for (const a of fresh) seen.add(a);

  const variants = unit.variants ?? [];
  if (variants.length < 2) {
    warnings.push(`問いの版（variants）が ${variants.length} 個です。2つ以上用意してください。`);
  }
  const holdouts = variants.filter((v) => v.holdout === true).length;
  if (holdouts === 0) {
    warnings.push("variants に holdout: true の版がありません。練習に出さない版を1つ決めてください。");
  } else if (holdouts > 1) {
    warnings.push(`holdout: true の版が ${holdouts} 個あります。1つだけにしてください。`);
  }
}

// ---------------------------------------------------------------- answer cues

/**
 * Words that give a wrong statement away without knowing the subject ("all", "always",
 * "never", "enough", "not needed", "harmless", "only"). The answer of 確認 (the item
 * marked "- [x]") should not contain them; write the mistake as a concrete fact instead.
 */
export const ABSOLUTE_WORDS = ["すべて", "必ず", "絶対", "ゼロ", "十分", "不要", "無害", "だけ"] as const;

/**
 * Definite negatives that give a wrong statement away the same way ("there is no way",
 * "cannot", "never happens"; L-005・L-016・L-022). Only these phrases, not every 「ない」:
 * plain negatives (「読めません」「届かない」) are ordinary facts, and the whole answers
 * 「誤りはない」「この情報では決められない」 are not statements.
 */
export const ABSOLUTE_NEGATIVES = [
  "方法はありません",
  "方法がありません",
  "方法はない",
  "できません",
  "できない",
  "ことはありません",
  "ことはない",
  "必要はありません",
  "必要はない",
  "ありえません",
  "ありえない",
] as const;

/** 確認's whole answers: not statements, so they are never checked for absolute words. */
const WHOLE_ANSWERS = ["誤りはない", "この情報では決められない"];

const markedItems = (src: string): string[] =>
  src
    .split(/\r?\n/)
    .map((l) => /^\s*- \[x\] (.+)$/.exec(l)?.[1]?.trim())
    .filter((x): x is string => Boolean(x));

/** Warnings for the cues a learner can answer from without the unit. */
export function checkAnswerCues(unit: Pick<Unit, "goal" | "sections">): string[] {
  const out: string[] = [];
  for (const item of markedItems(unit.sections.確認)) {
    if (WHOLE_ANSWERS.includes(item)) continue;
    const hits = [...ABSOLUTE_WORDS, ...ABSOLUTE_NEGATIVES].filter((w) => item.includes(w));
    if (hits.length > 0)
      out.push(
        `確認の答えに「${hits.join("・")}」が入っています。言い切りの語で答えがわかってしまうので、具体的な誤りにしてください。`,
      );
  }
  const goal = unit.goal ?? "";
  for (const item of markedItems(unit.sections.問い)) {
    if ([...item].length >= 2 && goal.includes(item))
      out.push(`goal に予想の答え「${item}」が入っています。答えがわからない書き方にしてください。`);
    else {
      const run = commonRun(item, goal);
      if ([...run].length >= GOAL_RUN)
        out.push(
          `goal と予想の答えが「${run}」の ${[...run].length} 文字続けて同じです。答えがわからない書き方にしてください。`,
        );
    }
  }
  return out;
}

/** A reason clause 「〜ので、」: AI mistakes are often written as "X, so Y". */
export const REASON_CLAUSE = "ので、";

/**
 * Warning when the wrong statement of 確認 is the only option with a 「〜ので、」 reason
 * clause: the shape alone points at it. Give another (correct) option a reason too, or
 * write the mistake without one.
 */
export function reasonCue(src: string): string | null {
  const items = src
    .split(/\r?\n/)
    .map((l) => /^\s*- (\[x\] )?(.+)$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ text: (m[2] ?? "").trim(), marked: Boolean(m[1]) }))
    .filter((it) => !WHOLE_ANSWERS.includes(it.text));
  const wrong = items.filter((it) => it.marked);
  if (wrong.length !== 1 || !wrong[0]?.text.includes(REASON_CLAUSE)) return null;
  if (items.some((it) => !it.marked && it.text.includes(REASON_CLAUSE))) return null;
  return `確認の答えだけが「〜${REASON_CLAUSE}」と理由を付けた形です。形で答えがわかってしまうので、ほかの選択肢にも理由の付いた文を入れるか、理由を外してください。`;
}

/** Characters in a row that the 予想 answer and the goal may share before it counts as a cue. */
export const GOAL_RUN = 5;

/** The longest run of characters both strings contain ({placeholders} never match). */
export function commonRun(a: string, b: string): string {
  // A {placeholder} becomes one character the goal never has.
  const x = [...a.replace(/\{[^}]*\}/g, "\u0000")];
  let best = "";
  for (let i = 0; i < x.length; i++) {
    for (let j = i + best.length + 1; j <= x.length; j++) {
      const s = x.slice(i, j).join("");
      if (s.includes("\u0000") || !b.includes(s)) break;
      best = s;
    }
  }
  return best;
}

// ---------------------------------------------------------------- 用語

/**
 * A 用語 section with word chips ("- [x] 語") starts with a question that does not
 * contain the word, and names the word in 「> 名前:」 (shown only after the pick).
 * Sections without chips (u0, the sample) are not checked.
 */
export function checkTermSection(src: string): string[] {
  const lines = src.split(/\r?\n/).map((l) => l.trim());
  const word = lines.map((l) => /^- \[x\] (.+)$/.exec(l)?.[1]?.trim()).find(Boolean);
  if (!word) return [];
  const out: string[] = [];
  const question = lines.find(
    (l) => l !== "" && !l.startsWith("-") && !l.startsWith(">") && !l.startsWith("<!--"),
  );
  if (!question) out.push("用語の1行目に、語を答えてもらう問いを書いてください。");
  else if (question.includes(word))
    out.push(
      `用語の1行目に答えの「${word}」が入っています。1行目は問いにして、名前は「> 名前:」に書いてください。`,
    );
  if (!lines.some((l) => /^>\s?名前[:：]\s*\S/.test(l)))
    out.push(`用語に「> 名前:」がありません。「これを${word}と呼びます。」のように書いてください。`);
  return out;
}

/**
 * L-187: the 確認's question (「> 質問:」, read before the 用語 step) must not contain the
 * term's word, or the learner copies it into the 用語 pick. Use the word in the 解説 instead.
 */
export function checkTermInAsked(term: string, check: string): string[] {
  const word = term
    .split(/\r?\n/)
    .map((l) => /^- \[x\] (.+)$/.exec(l.trim())?.[1]?.trim())
    .find(Boolean);
  if (!word) return [];
  const asked = check
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^>\s?質問[:：]/.test(l));
  return asked.some((l) => l.includes(word))
    ? [
        `確認の質問に用語の答え「${word}」が入っています。質問から外し、解説の終わりで1回だけ使ってください（L-187）。`,
      ]
    : [];
}

/** Characters in a row a 確認 item may share with the 用語 question's definition, next to the word. */
export const TERM_CHOICE_RUN = 6;

/**
 * A 確認 item (read before the 用語 step) may use the term's word, but not together with the
 * definition the 用語 question gives (「16進数は、0〜9 と A〜F の16文字で数を書きます」 for
 * 「0〜9 と A〜F の16文字で数を書く書き方…を、何と呼ぶでしょう？」): the learner pairs them.
 * Approximated as: the item contains the word and shares TERM_CHOICE_RUN or more characters in
 * a row with the question (without 「何と呼ぶでしょう？」). A warning, because a shared run is
 * only a sign; reword the item or change its definition part.
 */
export function checkTermInChoices(term: string, check: string): string[] {
  const lines = term.split(/\r?\n/).map((l) => l.trim());
  const word = lines.map((l) => /^- \[x\] (.+)$/.exec(l)?.[1]?.trim()).find(Boolean);
  const question = lines.find(
    (l) => l !== "" && !l.startsWith("-") && !l.startsWith(">") && !l.startsWith("<!--"),
  );
  if (!word || !question) return [];
  const definition = question.replace(/(を、|これを)?何と呼ぶでしょう？$/, "");
  const out: string[] = [];
  for (const it of stepItems(check)) {
    if (!it.text.includes(word)) continue;
    const run = commonRun(it.text.split(word).join("{}"), definition);
    if ([...run].length >= TERM_CHOICE_RUN)
      out.push(
        `確認の選択肢「${it.text}」に、用語の答え「${word}」と、用語の問いの定義「${run}」が並んでいます。語を言い換えるか、定義の部分を変えてください（L-055・L-166・L-238）。`,
      );
  }
  return out;
}

/**
 * Unit → concepts that checkTermInConcepts leaves out. Keep it short; each entry says why
 * the card does not give the 用語 answer away.
 * - 1-7 (answer 「アドレス」, the point's address) and NET-IP: the word is only part of
 *   「IPアドレス」, the machine's address taught in 1-5, a different thing. 1-7 itself must
 *   say IPアドレス (a Modbus device is the IP address and unit ID) in its 予想 answer, 触る
 *   and 確認, so the card adds nothing, and no concept name can avoid the word.
 */
export const TERM_IN_CONCEPT_ALLOWED: Readonly<Record<string, readonly string[]>> = {
  "1-7": ["NET-IP"],
};

/**
 * L-315: the concepts a unit can show before its 用語 step must not carry the term's word in
 * their name, short, aliases (en・site・it) or primer (figure and note, as parsePrimer reads
 * it: comments are never shown). The card puts them next to a definition, so the learner
 * reads the answer there. What the screen can show, and so what is checked:
 * - `requires`: the 「使う言葉」 chips and their 前提カード at the entrance (and the dotted
 *   words of the text, a smaller card of the same concepts);
 * - after a wrong 確認 pick, the 戻るカード of that item: offeredConcepts, the same function
 *   BacktrackPanel uses. So the item that is the answer ([x]) is skipped (picking it is not
 *   wrong), predict-step choice_concepts are skipped (never offered), concepts past
 *   MAX_OFFERED are skipped, and so are the concepts the unit itself teaches or introduces
 *   (they stay in choice_concepts for wordStates only).
 * A pair in TERM_IN_CONCEPT_ALLOWED is not checked; each says why.
 */
export function checkTermInConcepts(
  unit: Pick<Unit, "sections" | "requires" | "choice_concepts" | "teaches" | "introduces"> & {
    id?: string;
  },
  concepts: readonly Concept[],
  primerTexts: ReadonlyMap<string, string>,
): string[] {
  const word = (unit.sections.用語 ?? "")
    .split(/\r?\n/)
    .map((l) => /^- \[x\] (.+)$/.exec(l.trim())?.[1]?.trim())
    .find(Boolean);
  if (!word) return [];
  const offered = stepItems(unit.sections.確認 ?? "").flatMap((it, i) =>
    it.marked ? [] : offeredConcepts(unit, i),
  );
  const allowed = new Set(unit.id ? (TERM_IN_CONCEPT_ALLOWED[unit.id] ?? []) : []);
  const ids = new Set([...(unit.requires ?? []), ...offered].filter((id) => !allowed.has(id)));
  const out: string[] = [];
  for (const id of ids) {
    const c = concepts.find((x) => x.id === id);
    if (!c) continue;
    const fields: [string, string][] = [
      ["name", c.name],
      ["short", c.short],
      ["aliases.en", c.aliases?.en ?? ""],
      ["aliases.site", (c.aliases?.site ?? []).join("・")],
      ["aliases.it", c.aliases?.it ?? ""],
      ["primer", c.primer ? shownPrimer(primerTexts.get(c.primer) ?? "") : ""],
    ];
    const hit = fields.filter(([, text]) => text.includes(word)).map(([k]) => k);
    if (hit.length)
      out.push(
        `用語の答え「${word}」が、戻るカード・前提カードに出る概念 ${id} の ${hit.join("・")} に入っています。用語の問いより前に読めてしまうので、外してください（L-315）。`,
      );
  }
  return out;
}

/** The text of a primer file that PrimerCard shows: the figure (label and lines) and the note. */
function shownPrimer(src: string): string {
  if (!src) return "";
  const p = parsePrimer(src);
  return [p.figure?.label ?? "", ...(p.figure?.lines ?? []), p.note].join("\n");
}

// ---------------------------------------------------------------- helpers

function rawFrontmatter(source: string): Record<string, unknown> | undefined {
  const m = FRONTMATTER.exec(source);
  if (!m) return undefined;
  try {
    const data: unknown = parseYaml(m[1] ?? "");
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function rawId(source: string): string | undefined {
  const id = rawFrontmatter(source)?.id;
  return typeof id === "string" ? id : undefined;
}

/** Course order: u0, 1-1, 1-2, ... 8-9. Anything else (the hidden sample) goes last. */
export function unitOrder(id: string | undefined): number {
  if (id === "u0") return 0;
  const m = /^([1-8])-([1-9])$/.exec(id ?? "");
  if (!m) return Number.MAX_SAFE_INTEGER;
  return Number(m[1]) * 100 + Number(m[2]);
}
