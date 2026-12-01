import {
  clockAt,
  formatShift,
  instantOf,
  isoWithOffset,
  offsetOf,
  type Placement,
  placeOnGraph,
} from "../../../engine";

/**
 * Unit 5-3: the UTC offset at the end of a time. The graph is shown in Japan time
 * (+09:00). Where a written time lands, and how far it is from the real read time, come
 * from src/engine/timezone.ts; only the written texts are set here.
 *
 * The 予想 uses a read at 13:05 (Japan time); the 触る cards use another read, R-1's
 * 冷水出口温度 at 08:20 (as in 5-2, R-1 is read over OPC UA), so the 予想's answer is not a
 * card's answer (L-143). 08:20 in Japan is 23:20 UTC of the day before.
 */

/** The graph and the site: Japan time. */
export const JST = 540;

const at = (iso: string) => instantOf(iso);

export interface TzVariant {
  id: string;
  holdout?: boolean;
  /** How the AI wrote the time read at 13:05 Japan time. */
  written: string;
}

/** The 予想's read: 2026-11-30 13:05:00 Japan time. */
export const ASK_READ = "2026-11-30T13:05:00+09:00";

export const TZ_VARIANTS: readonly TzVariant[] = [
  { id: "5-3-a", written: "2026-11-30T13:05:00Z" },
  { id: "5-3-b", written: "2026-11-30T04:05:00Z" },
  { id: "5-3-h", holdout: true, written: "2026-11-30T04:05:00+09:00" },
];

/** The three clocks the 予想 offers: the right one and two others, from the engine. */
const ASK_CLOCKS = ["2026-11-30T13:05:00+09:00", "2026-11-30T13:05:00Z", "2026-11-30T04:05:00+09:00"].map(
  (t) => clockAt(at(t), JST),
);

/** 「Z（時差 0）」「+09:00」「時差なし」 */
export function offsetText(written: string): string {
  const off = offsetOf(written);
  if (off === null) return "時差なし";
  if (written.endsWith("Z") || written.endsWith("z")) return "Z（時差 0）";
  return written.slice(-6);
}

function placed(written: string, read: string) {
  return placeOnGraph(written, at(read), JST);
}

function placeClock(p: Placement): string {
  if (p.kind === "depends") throw new Error("5-3: the 予想 has an offset");
  return p.clock;
}

export function tzAnswer(v: TzVariant): string {
  const p = placed(v.written, ASK_READ);
  if (p.kind === "depends") throw new Error("5-3: the 予想 has an offset");
  const num = v.written.slice(11, 16);
  if (p.kind === "same")
    return `${p.clock} に並びます。末尾の Z は時差 0 の印で、${num} に日本時間の時差（+9時間）を足すと ${p.clock}。読んだ時刻と同じ瞬間です。`;
  if (p.kind === "later")
    return `${p.clock} に並びます。末尾の Z は時差 0 の印なので、${num} は時差 0 の ${num} と読まれ、日本時間では${formatShift(p.shiftS)}の ${p.clock} です。`;
  return `${p.clock} に並びます。+09:00 は「日本時間の時刻」という印なので、${num} は日本時間の ${num} と読まれ、${formatShift(p.shiftS)}にずれます。`;
}

export function tzVars(v: TzVariant): Record<string, string> {
  const right = placeClock(placed(v.written, ASK_READ));
  const others = ASK_CLOCKS.filter((c) => c !== right);
  return {
    written: v.written,
    read: clockAt(at(ASK_READ), JST),
    right,
    wrong1: others[0] ?? "",
    wrong2: others[1] ?? "",
    answer: tzAnswer(v),
  };
}

/** The 触る's read: R-1's 冷水出口温度 at 2026-11-30 08:20:00 Japan time. */
export const TOUCH_READ = "2026-11-30T08:20:00+09:00";

export type TzPick = "same" | "later" | "earlier" | "depends";

export interface TzCard {
  key: string;
  written: string;
  /** Said once placed right, after the generic sentence. */
  extra?: string;
}

/**
 * Six cards for four answers; the read time is the right answer three times, and the last
 * card goes to an answer already used (L-043).
 */
export const TZ_CARDS: readonly TzCard[] = [
  { key: "jst-offset", written: "2026-11-30T08:20:00+09:00" },
  { key: "utc-z", written: "2026-11-29T23:20:00Z" },
  { key: "jst-as-z", written: "2026-11-30T08:20:00Z" },
  { key: "utc-as-jst", written: "2026-11-29T23:20:00+09:00" },
  { key: "no-offset", written: "2026-11-30T08:20:00" },
  {
    key: "product",
    written: "2026-11-29T23:20:00+00:00",
    extra:
      "この道場が手本にしている製品 facility-point-gateway は、この形で送ります。読んだ時刻を時差 0 にそろえ、末尾に +00:00 を付けます（実際は秒の下に小数も付きます）。",
  },
];

/** Where a card lands, as the pick it needs. */
export function tzPickOf(c: TzCard): TzPick {
  return placed(c.written, TOUCH_READ).kind;
}

/** 「08:20」 or 「前の日の 23:20」 on the graph (shown in Japan time). */
export function dayClock(epochMs: number): string {
  const day = isoWithOffset(epochMs, JST).slice(0, 10);
  const readDay = TOUCH_READ.slice(0, 10);
  const clock = clockAt(epochMs, JST);
  if (day === readDay) return clock;
  return day < readDay ? `前の日の ${clock}` : `次の日の ${clock}`;
}

/** The pick buttons, in a fixed order; labels come from the engine. */
export function tzPickLabels(): Record<TzPick, string> {
  const read = at(TOUCH_READ);
  return {
    same: dayClock(read),
    later: dayClock(read + 9 * 3600_000),
    earlier: dayClock(read - 9 * 3600_000),
    depends: "読む側しだい",
  };
}
export const TZ_PICKS: readonly TzPick[] = ["same", "later", "earlier", "depends"];

export interface TzProgress {
  done: string[];
  current: TzCard | null;
  last: { card: TzCard; pick: TzPick; right: boolean } | null;
  finished: boolean;
}

const isPick = (x: unknown): x is TzPick =>
  x === "same" || x === "later" || x === "earlier" || x === "depends";

export function tzProgress(actions: readonly Record<string, unknown>[]): TzProgress {
  const done: string[] = [];
  let last: TzProgress["last"] = null;
  const now = () => TZ_CARDS.find((c) => !done.includes(c.key)) ?? null;
  for (const a of actions) {
    const cur = now();
    if (!cur || a.action !== "place" || a.card !== cur.key || !isPick(a.pick)) continue;
    const right = a.pick === tzPickOf(cur);
    if (right) done.push(cur.key);
    last = { card: cur, pick: a.pick, right };
  }
  const current = now();
  return { done, current, last, finished: current === null };
}

export function tzFeedback(last: NonNullable<TzProgress["last"]>): string {
  const c = last.card;
  if (!last.right)
    return "末尾の時差（Z・+09:00・+00:00・なし）を見て、日本時間のグラフでは何時になるかを考えて、もう一度選びましょう。";
  const p = placed(c.written, TOUCH_READ);
  const extra = c.extra ?? "";
  if (p.kind === "depends")
    return `そうです。時差がないので、日本時間として読む側では ${p.asLocal}、時差 0 として読む側では ${p.asUtc} に並びます。インターネットの時刻の書き方の決まり（RFC 3339）では、時差は省きません。${extra}`;
  const where = dayClock(at(TOUCH_READ) + p.shiftS * 1000);
  const off = offsetText(c.written);
  if (p.kind === "same")
    return off.startsWith("+09")
      ? `そうです。日本時間の数字に +09:00 が付いているので、そのまま ${where} です。${extra}`
      : `そうです。時差 0 の時刻なので、${addNine(c.written, where)}${extra}`;
  if (p.kind === "later")
    return `そうです。日本時間の数字に Z を付けたため、時差 0 の時刻と読まれ、${formatShift(p.shiftS)}の、${where} に並びます。${extra}`;
  return `そうです。時差 0 で書くべき ${c.written.slice(11, 16)} に +09:00 を付けたため、日本時間の時刻と読まれ、${formatShift(p.shiftS)}の、${where} に並びます。${extra}`;
}

/** 「29日の 23:20 に9時間足すと、日付が1日進んで日本時間の 30日の 08:20 です。」, or 「9時間足すと日本時間の 08:20 です。」 */
function addNine(written: string, where: string): string {
  const wDay = Number(written.slice(8, 10));
  const rDay = Number(TOUCH_READ.slice(8, 10));
  if (wDay === rDay) return `9時間足すと日本時間の ${where} です。`;
  return `${wDay}日の ${written.slice(11, 16)} に9時間足すと、日付が1日進んで日本時間の ${rDay}日の ${where} です。同じ瞬間です。`;
}

/** What the graph draws for a card: points (epoch ms) and whether they are off. */
export function graphPoints(c: TzCard): { ms: number; label: string; kind: "ok" | "off" | "maybe" }[] {
  const p = placed(c.written, TOUCH_READ);
  if (p.kind === "depends")
    return [
      { ms: instantOf(c.written, JST), label: `${dayClock(instantOf(c.written, JST))}？`, kind: "maybe" },
      { ms: instantOf(c.written, 0), label: `${dayClock(instantOf(c.written, 0))}？`, kind: "maybe" },
    ];
  const ms = at(TOUCH_READ) + p.shiftS * 1000;
  return [{ ms, label: dayClock(ms), kind: p.kind === "same" ? "ok" : "off" }];
}

/** 「ことば」 of 触る. */
export const TZ_WORDS: readonly [string, string][] = [
  [
    "時差（+09:00 など）",
    "時刻の末尾に付け、その時刻が基準の時刻（時差 0）より何時間何分ずれているかを表します。+ は進み、- は遅れです。日本時間は +09:00 です。時差 0 の時刻を日本時間で見るときは、9時間足します。",
  ],
  ["Z", "時差 0 の印です。+00:00 と同じ瞬間を表します。"],
  ["グラフ", "日本時間で表示します。点線が、本当に読んだ時刻（08:20）です。"],
];

export const TZ_DONE =
  "時差を付けて書けば、日本時間でも時差 0 でも、同じ瞬間を指せます。数字と時差の組み合わせを間違えると、点は何時間もずれます（このカードでは9時間）。時差がなければ、読む側で意味が分かれます。";

/** The 確認's scene (fixed text, as in the question). */
export const CHECK_READ = ASK_READ;
export function checkRows(): [string, string][] {
  return [
    ["読んだ時刻", `日本時間の ${CHECK_READ.slice(0, 10)} ${CHECK_READ.slice(11, 19)}`],
    ["グラフ", "日本時間で表示する"],
  ];
}

/** The 触る screen as text for `npm run sheet`. */
export function tzSheetTouch(): string {
  const labels = tzPickLabels();
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...TZ_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ゲートウェイが冷凍機 R-1 の冷水出口温度を、日本時間の ${TOUCH_READ.slice(0, 10)} ${TOUCH_READ.slice(11, 19)} に読みました。その時刻の書き方のカードが1枚ずつ出ます（${TZ_CARDS.length}枚。答えは ${TZ_PICKS.length}つなので、同じ答えになるカードもあります）。日本時間のグラフで点がどこに並ぶかを、${TZ_PICKS.map((k) => labels[k]).join("／")} から選びます。選ぶと、グラフに点が出ます。違うときは「末尾の時差（…）を見て、…もう一度選びましょう。」が返り、同じカードで選び直します。`,
    "",
    ...TZ_CARDS.map((c, i) => `${i + 1}. ${c.written}`),
    "",
    "選んだあとに出る文（正しく選ぶと出ます。上から順に解き、先に読まないでください）:",
    "",
    ...TZ_CARDS.map((c, i) => `${i + 1}. 「${tzFeedback({ card: c, pick: tzPickOf(c), right: true })}」`),
    "",
    `全部終えると: 「${TZ_DONE}」`,
  ].join("\n");
}

export function tzSheetStage(v: TzVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- 読んだ時刻: 日本時間の ${ASK_READ.slice(0, 10)} ${ASK_READ.slice(11, 19)}`,
      `- AI が書いた時刻: ${v.written}`,
      "- グラフ: 日本時間で表示する",
    ].join("\n");
  return ["画面の図（確認の上に出ます）:", "", ...checkRows().map(([a, b]) => `- ${a}: ${b}`)].join("\n");
}
