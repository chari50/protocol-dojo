import { apparentGapMin, type ClockedRead, dbOrder, hhmm, stampedMin } from "../../../engine";

/**
 * Unit 5-6 「2台のゲートウェイと時計のずれ」: GW-1 reads AHU-1's supply air temperature and GW-2
 * reads P-1's pump fault; each stamps its reads with its own clock (gateway_ts — facility-point-
 * gateway's json_v1 `timestamp` is the read time on the host's clock). Shift GW-2's clock and the
 * DB, which sorts by gateway_ts, interleaves the two wrongly. Every time comes from
 * src/engine/clock.ts.
 *
 * GW-1 / AHU-1 (BACnet 1201) / P-1 (the pump panel of 3-2・4-3, its fault point: 0 なし・1 あり)
 * keep their assignments (L-035). GW-2 is this unit's own.
 */

const fmt = (v: number) => v.toFixed(1);
const signed = (m: number) => (m > 0 ? `+${m}分` : m < 0 ? `−${-m}分` : "0分");

// ---------------------------------------------------------------- 触る

export type Gw = "GW-1" | "GW-2";

export interface TouchRead {
  gw: Gw;
  realMin: number;
  point: string;
  value: string;
}

const T10 = 10 * 60;

/** 問いとは別の日: GW-1 reads every 2 min on even minutes, GW-2 on odd ones (no ties). */
export const TOUCH_READS: readonly TouchRead[] = [
  { gw: "GW-1", realMin: T10, point: "AHU-1 給気温度", value: fmt(19.6) },
  { gw: "GW-2", realMin: T10 + 1, point: "P-1 故障", value: "あり" },
  { gw: "GW-1", realMin: T10 + 2, point: "AHU-1 給気温度", value: fmt(19.6) },
  { gw: "GW-2", realMin: T10 + 3, point: "P-1 故障", value: "なし" },
  { gw: "GW-1", realMin: T10 + 4, point: "AHU-1 給気温度", value: fmt(19.6) },
  { gw: "GW-2", realMin: T10 + 5, point: "P-1 故障", value: "なし" },
  { gw: "GW-1", realMin: T10 + 6, point: "AHU-1 給気温度", value: fmt(18.3) },
  { gw: "GW-2", realMin: T10 + 7, point: "P-1 故障", value: "なし" },
  { gw: "GW-1", realMin: T10 + 8, point: "AHU-1 給気温度", value: fmt(17.2) },
];

/** The two reads the 触る compares: the pump's fault clears, then the supply air starts to fall. */
export const CLEARED = TOUCH_READS[3] as TouchRead;
export const FALLS = TOUCH_READS[6] as TouchRead;

export const OFFSETS = [-4, -2, 0, 2, 4] as const;
export type Offset = (typeof OFFSETS)[number];
export const OFFSET_LABEL = (o: Offset) => (o === 0 ? "合わせる" : signed(o));

export interface Row extends ClockedRead, TouchRead {
  stamp: string;
  received: string;
}

/** The DB's rows for GW-2's clock `off` (GW-1's clock is right). */
export function rowsFor(off: number): Row[] {
  return dbOrder(
    TOUCH_READS.map((r) => ({
      ...r,
      offsetMin: r.gw === "GW-2" ? off : 0,
      stamp: hhmm(stampedMin(r.realMin, r.gw === "GW-2" ? off : 0)),
      received: hhmm(r.realMin),
    })),
  );
}

const clocked = (r: TouchRead, off: number): ClockedRead => ({
  realMin: r.realMin,
  offsetMin: r.gw === "GW-2" ? off : 0,
});

/** Minutes from the fault clearing to the fall, as the DB shows them (negative: the fall first). */
export const shownGap = (off: number) => apparentGapMin(clocked(CLEARED, off), clocked(FALLS, off));

export const TASKS = [
  { id: "ahead", title: "GW-2 の時計を4分進める" },
  { id: "behind", title: "GW-2 の時計を4分遅らせる" },
  { id: "fix", title: "GW-2 の時計を合わせ直す" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface ClockTouch {
  off: Offset;
  done: TaskId[];
  all: boolean;
}

export function clockTouch(actions: readonly Record<string, unknown>[]): ClockTouch {
  let off: Offset = 0;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action !== "offset" || !(OFFSETS as readonly unknown[]).includes(a.off)) continue;
    off = a.off as Offset;
    const t: TaskId | null =
      off === 4 ? "ahead" : off === -4 ? "behind" : off === 0 && done.length > 0 ? "fix" : null;
    if (t && !done.includes(t)) done.push(t);
  }
  return { off, done, all: done.length === TASKS.length };
}

/** The sentence under the table for GW-2's clock `off` (engine numbers only). */
export function clockNote(off: number): string {
  const g = shownGap(off);
  const c = hhmm(stampedMin(CLEARED.realMin, off));
  const real = hhmm(CLEARED.realMin);
  const fall = hhmm(FALLS.realMin);
  if (off === 0)
    return `2台とも時計が合っています。P-1 の故障が ${real} に消え、その${g}分あとの ${fall} から給気温度が下がり始めました。gateway_ts と received_ts は同じ時刻です。`;
  const lead =
    off > 0
      ? `GW-2 は、${real} に読んだ値に、${off}分進んだ時計で ${c} を付けます。`
      : `GW-2 は、${real} に読んだ値に、${-off}分遅れた時計で ${c} を付けます。`;
  const order =
    g < 0
      ? `給気温度が下がり始めた ${fall} より後ろに並び、故障が消える前に温度が下がったように見えます。`
      : `故障が消えてから給気温度が下がるまでが、${g}分に見えます。`;
  const recv = `GW-2 の行は、gateway_ts が received_ts より${Math.abs(off)}分${off > 0 ? "あと" : "前"}です。`;
  return `${lead}${order}${recv}GW-1 の行どうし、GW-2 の行どうしの前後は変わりません。`;
}

/** 「ことば」 of 触る. */
export const CLOCK_WORDS: readonly [string, string][] = [
  ["gateway_ts", "ゲートウェイが読んだ時刻です（5-2）。ゲートウェイが、自分の時計で付けます。"],
  [
    "received_ts",
    "クラウドが受けた時刻です。クラウドの時計で付けます。この画面では、読んだ値はすぐ届きます。",
  ],
  ["時計のずれ", "機械の時計は、正しい時刻から少しずつ進んだり遅れたりします。"],
  ["DB の並び", "DB の画面は、値を gateway_ts の順に並べて見せます。"],
];

export const CLOCK_PREMISE = `問いとは別の日の場面です。GW-1 が AHU-1 の給気温度を、GW-2 が P-1 のポンプの故障（あり・なし）を、2分ごとに読みます。正しい時刻で ${hhmm(CLEARED.realMin)} に読んだ回で P-1 の故障が「なし」に戻り、${hhmm(FALLS.realMin)} から給気温度が下がり始めました。GW-1 の時計は正しく、上のボタンで GW-2 の時計をずらします。`;

export const CLOCK_DONE = `${TASKS.length}つをためしました。DB の並びは、それぞれのゲートウェイの時計で決まりました。`;

export const CLOCK_PRODUCT =
  "facility-point-gateway は、送る1件の時刻（json_v1 の timestamp。この単元の gateway_ts）を、動いている機械の時計で付けます。OPC UA のサーバーが値に付けた時刻（SourceTimestamp など）も、送る時刻には使いません。時計は自分では合わせず、OS の時刻同期（chronyd など）に任せます。電池で時計を保てない小さな機械は、電源を入れ直すと、ずっと前の日付から動き出すことがあります。そのため、起動のときと点検のコマンド（gateway doctor）は、時計がそのソフトウェアの版が公開された日より前を指していると知らせますが、数分のずれは見分けません。設定すれば BACnet 機器の時計を読んでゲートウェイの時計と比べ、ずれを状態の画面に出します。機器の時計を合わせ直すことはしません。";

// ---------------------------------------------------------------- 予想

export interface ClockVariant {
  id: string;
  holdout?: boolean;
  /** GW-2's clock (minutes, + = ahead). */
  off: number;
  /** True minute after 13:00 at which GW-1 read the first risen supply air temperature. */
  rise: number;
}

export const CLOCK_VARIANTS: readonly ClockVariant[] = [
  { id: "5-6-a", off: 4, rise: 2 },
  { id: "5-6-b", off: -4, rise: 2 },
  { id: "5-6-h", holdout: true, off: 6, rise: 2 },
];

const T13 = 13 * 60;

/** "故障が3分あと" etc.: where P-1's fault (GW-2) sits against the rise (GW-1) in the DB. */
export function placeText(faultOff: number, rise: number): string {
  const g = apparentGapMin({ realMin: T13 + rise, offsetMin: 0 }, { realMin: T13, offsetMin: faultOff });
  if (g === 0) return "故障と同じ時刻";
  return g > 0 ? `故障が${g}分あと` : `故障が${-g}分前`;
}

export function clockVars(v: ClockVariant): Record<string, string> {
  const right = placeText(v.off, v.rise);
  const stamp = hhmm(T13 + v.off);
  const riseAt = hhmm(T13 + v.rise);
  const how = v.off > 0 ? `${v.off}分進んだ` : `${-v.off}分遅れた`;
  const tail =
    v.off > 0
      ? `GW-1 の ${riseAt} より後ろに並ぶので、DB では、給気温度が先に上がったように見えます。`
      : `DB では、故障から給気温度が上がるまでが、本当の${v.rise}分より長く見えます。`;
  return {
    off: v.off > 0 ? `${v.off}分進んで` : `${-v.off}分遅れて`,
    rise: riseAt,
    right,
    w1: placeText(0, v.rise),
    w2: placeText(-v.off, v.rise),
    answer: `${right}です。GW-2 は、13:00 に読んだ値に、${how}時計で ${stamp} を付けます。${tail}次の画面で、時計のずれを動かして、並びを見ましょう。`,
  };
}

export function predictLines(v: ClockVariant): string[] {
  const x = clockVars(v);
  return [
    "GW-1 ─ AHU-1 の給気温度　／　GW-2 ─ P-1 のポンプの故障（P-1 は AHU-1 に冷水を送る）",
    "どちらも1分ごとに読み、すぐクラウドへ送る。DB の画面は gateway_ts の順に並べて見せる",
    "gateway_ts は、読んだゲートウェイが自分の時計で付ける",
    `GW-1 の時計は正しい。GW-2 の時計は ${x.off}いる`,
    `正しい時刻で: 13:00 に読んだ回で P-1 の故障が「あり」になり、${x.rise} に読んだ回から給気温度が上がり始めた`,
  ];
}

// ---------------------------------------------------------------- 確認

export const CHECK_OFFSET = 5;

export const CHECK_LINES: readonly string[] = [
  "GW-1 ─ AHU-1 の給気温度（この点を読むのは GW-1 の1台）",
  `GW-1 の時計: ${CHECK_OFFSET}分進んでいる　／　クラウドと中央監視の時計: 正しい`,
  "DB の1時間の平均: gateway_ts が 13:00〜14:00（14:00 ちょうどは入れない）の値",
];

// ---------------------------------------------------------------- sheet

export function clockSheetStage(v: ClockVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function rowText(r: Row): string {
  return `${r.stamp}　${r.point}　${r.value}　received_ts ${r.received}`;
}

export function clockSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...CLOCK_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${CLOCK_PREMISE}`,
    "",
    `ボタン: GW-2 の時計 ${OFFSETS.map((o) => `「${OFFSET_LABEL(o)}」`).join("・")}。押すと、DB の並び（gateway_ts・点・value・received_ts）の表と、下の文が変わります。`,
    "",
    `時計が合っているときの表: ${rowsFor(0)
      .map((r) => rowText(r))
      .join(" / ")}`,
    `その下の文: 「${clockNote(0)}」`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "ためしたあとに出る表と文（そのボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...OFFSETS.filter((o) => o !== 0).map(
      (o) =>
        `- 「${OFFSET_LABEL(o)}」: ${rowsFor(o)
          .map((r) => rowText(r))
          .join(" / ")}。下に「${clockNote(o)}」`,
    ),
    `- 3つためすと: 「${CLOCK_DONE}」`,
  ].join("\n");
}

export { signed as signedMin };
