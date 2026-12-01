import {
  deviceShare,
  ILLEGAL_DATA_VALUE,
  MAX_READ_REGISTERS,
  PRODUCT_BLOCK_DEFAULT,
  type QuantityReply,
  readQuantityReply,
  refreshSeconds,
  registersDelivered,
  requestQuantities,
  roundFits,
  roundSeconds,
  sendablePerSecond,
} from "../../../engine";

/**
 * Unit 2-5 「500点を1秒ごとに読む設計」: one Modbus-TCP control panel, its holding registers in
 * a row, read one request at a time. The learner turns how many registers one request asks
 * for and reads one round; how many requests, how long the round takes and whether the panel
 * answers come from src/engine/bulk.ts.
 *
 * The panel DDC-5 is this unit's own (L-035・L-063: 192.0.2.110 is used nowhere else). The
 * 0.05 s per request is an example figure for the screen (as 8-1 uses 0.2 s), and it is kept
 * the same whatever the number of registers (stated on screen).
 *
 * Product facts are from facility-point-gateway: ModbusDeviceConfig.block_reads /
 * max_block_registers (default 64, at most 125), modbus/blocks.py (gaps never bridged),
 * scheduler.py (an overrun round skips the missed ticks), lint_points.py (warns above 10
 * requests per second to one device).
 */

export const PANEL = { name: "制御盤 DDC-5", short: "DDC-5", host: "192.0.2.110", port: 502 } as const;
/** Seconds from a request to its answer (example figure). */
export const SECONDS = 0.05;
/** The 触る scene: 500 holding registers in a row, read every second. */
export const TOUCH_POINTS = 500;
export const TOUCH_INTERVAL = 1;
/** The registers per request the knob offers (126 is one past the limit). */
export const PER_STEPS = [
  1,
  10,
  50,
  PRODUCT_BLOCK_DEFAULT,
  MAX_READ_REGISTERS,
  MAX_READ_REGISTERS + 1,
] as const;
/** facility-point-gateway's `gateway lint-points` warns above this many requests per second to one device. */
export const LINT_RATE = 10;

const fmtS = (s: number): string => String(Number(s.toFixed(3)));
const fmtWari = (share: number): string => String(Math.round(share * 100) / 10);

// ---------------------------------------------------------------- 予想

export interface BulkVariant {
  id: string;
  holdout?: boolean;
  points: number;
  interval: number;
}

export const BULK_VARIANTS: readonly BulkVariant[] = [
  { id: "2-5-a", points: 500, interval: 1 },
  { id: "2-5-b", points: 60, interval: 5 },
  { id: "2-5-h", holdout: true, points: 300, interval: 10 },
];

/** One round when every point is its own request (the 予想). */
export const oneByOneSeconds = (v: Pick<BulkVariant, "points">): number => roundSeconds(v.points, SECONDS);
export const predictFits = (v: BulkVariant): boolean => roundFits(oneByOneSeconds(v), v.interval);

export function bulkVars(v: BulkVariant): Record<string, string> {
  const fits = predictFits(v);
  const s = fmtS(oneByOneSeconds(v));
  return {
    points: String(v.points),
    interval: String(v.interval),
    right: fits ? "収まる" : "収まらない",
    wrong: fits ? "収まらない" : "収まる",
    answer: fits
      ? `収まります。1回 ${SECONDS}秒の要求を ${v.points}回、1つずつ順に待つと、1周は ${s}秒で、${v.interval}秒より短く終わります。`
      : `収まりません。1回 ${SECONDS}秒の要求を ${v.points}回、1つずつ順に待つと、1周に ${s}秒かかり、${v.interval}秒を超えます。`,
  };
}

// ---------------------------------------------------------------- 触る

export interface RoundResult {
  per: number;
  requests: number;
  /** The reply to the first (full-sized) request. */
  reply: QuantityReply;
  /** Registers the last request asks for (the rest of the round). */
  lastCount: number;
  /** Requests answered with an exception. */
  refused: number;
  /** Registers whose values arrived. */
  delivered: number;
  /** Seconds for the round. */
  seconds: number;
  fits: boolean;
  /** Requests per second the setting asks for (lint-points' requests_per_s). */
  rate: number;
  /** Requests the panel can answer in a second, one at a time. */
  sendable: number;
  /** Share (0..) of the panel's time spent answering. */
  share: number;
}

/** One round over the 触る scene at `per` registers per request (engine). */
export function touchRound(per: number): RoundResult {
  const size = Math.min(per, TOUCH_POINTS);
  const quantities = requestQuantities(TOUCH_POINTS, size);
  const requests = quantities.length;
  const seconds = roundSeconds(requests, SECONDS);
  return {
    per,
    requests,
    reply: readQuantityReply(size),
    lastCount: quantities.at(-1) ?? 0,
    refused: quantities.filter((q) => readQuantityReply(q).kind === "exception").length,
    delivered: registersDelivered(TOUCH_POINTS, size),
    seconds,
    fits: roundFits(seconds, TOUCH_INTERVAL),
    rate: requests / TOUCH_INTERVAL,
    sendable: sendablePerSecond(SECONDS),
    share: deviceShare(requests, TOUCH_INTERVAL, SECONDS),
  };
}

/** Seconds between fresh values: the scheduler starts the next round on the first tick after this one ends (engine). */
export const refreshAfter = (r: RoundResult): number => refreshSeconds(r.seconds, TOUCH_INTERVAL);

export type TaskKey = "one" | "fit" | "over";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  { key: "one", label: "1回に1個ずつで1周読む", doneText: "1周が間隔を大きく超えました。" },
  {
    key: "fit",
    label: `1周が${TOUCH_INTERVAL}秒に収まり、値も届く数で読む`,
    doneText: `1周が間隔に収まりました（${PER_STEPS.filter((p) => {
      const r = touchRound(p);
      return r.refused === 0 && r.fits;
    }).join("・")}個のどれでもかまいません）。`,
  },
  {
    key: "over",
    label: `${MAX_READ_REGISTERS + 1}個ずつで1周読む`,
    doneText: `${MAX_READ_REGISTERS + 1}個を求めた要求には、値が返りませんでした。`,
  },
];

export interface BulkProgress {
  step: number;
  last: RoundResult | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

/** The 触る state, replayed from sim_actions (read defensively). */
export function bulkProgress(actions: readonly Record<string, unknown>[]): BulkProgress {
  let step = 0;
  let last: RoundResult | null = null;
  const tasks: Record<TaskKey, boolean> = { one: false, fit: false, over: false };
  for (const a of actions) {
    if (a.action === "per") {
      const to = a.to;
      if (typeof to === "number" && Number.isInteger(to) && to >= 0 && to < PER_STEPS.length) step = to;
    } else if (a.action === "round") {
      const per = PER_STEPS[step] ?? 1;
      last = touchRound(per);
      if (per === 1) tasks.one = true;
      if (last.refused === 0 && last.fits) tasks.fit = true;
      if (last.refused > 0) tasks.over = true;
    }
  }
  return { step, last, tasks, done: Object.values(tasks).every(Boolean) };
}

/** The request line, as the learner reads it. */
export const requestText = (per: number): string =>
  `${PANEL.host}:${PANEL.port}・保持レジスタを読む要求・アドレス 0 から ${per}個`;

/** The result rows: [label, text]. */
export function roundRows(r: RoundResult): [string, string][] {
  if (r.refused > 0) {
    const code = `例外 ${String(ILLEGAL_DATA_VALUE).padStart(2, "0")}`;
    if (r.refused === r.requests)
      return [
        ["返事", `${code}（${r.requests}回とも）`],
        ["届いた値", "0個"],
      ];
    const from = TOUCH_POINTS - r.delivered;
    return [
      ["返事", `${r.refused}回は${code}、最後の ${r.lastCount}個の要求だけ値が届く`],
      ["届いた値", `${r.delivered}個（アドレス ${from}〜${TOUCH_POINTS - 1}）`],
    ];
  }
  return [
    ["要求", `${r.requests}回`],
    ["1周", `${fmtS(r.seconds)}秒（間隔 ${TOUCH_INTERVAL}秒）`],
    r.fits
      ? ["1秒あたりの要求", `${fmtS(r.rate)}回`]
      : ["1秒あたり", `求める回数 ${fmtS(r.rate)}回（返事を待って送るので、送れるのは ${r.sendable}回まで）`],
    [
      "返事に使う時間",
      r.fits
        ? `1秒のうち ${fmtS(r.share * TOUCH_INTERVAL)}秒（${fmtWari(r.share)}割）`
        : `1秒すべて（${TOUCH_INTERVAL}秒で読み終わらない）`,
    ],
  ];
}

/** Said under the result. */
export function roundFeedback(r: RoundResult): string {
  if (r.refused > 0) {
    const rule = `保持レジスタを読む要求の数は、規格で 1〜${MAX_READ_REGISTERS} 個です。facility-point-gateway は、max_block_registers を ${MAX_READ_REGISTERS} より大きくした gateway.yaml を読み込みません。`;
    if (r.refused === r.requests)
      return `${PANEL.short} は、${r.per}個を求めるどの要求にも例外 03 を返し、値は1つも届きませんでした。${rule}`;
    return `${PANEL.short} は、${r.per}個を求めた${r.refused}回の要求に例外 03 を返しました。届いたのは、最後の ${r.lastCount}個だけです。${rule}`;
  }
  const head = `${TOUCH_POINTS}個を ${r.per}個ずつ、${r.requests}回の要求で読み、1周は ${fmtS(r.seconds)}秒でした。`;
  if (!r.fits)
    return `${head}${TOUCH_INTERVAL}秒ごとに読むはずが、1周を終えるまでに次の回が来ます。facility-point-gateway は、1周を最後まで読み終えてから、間に合わなかった回を飛ばし、次の刻みで次の1周を始めます。値が新しくなるのは、${fmtS(refreshAfter(r))}秒ごとです。`;
  const busy = `${PANEL.short} は1秒のうち ${fmtS(r.share * TOUCH_INTERVAL)}秒を、ゲートウェイへの返事に使います。同じ ${PANEL.short} には、中央監視の問い合わせも来ます。`;
  const lint =
    r.rate > LINT_RATE
      ? `1秒あたり ${fmtS(r.rate)}回は、gateway lint-points が注意を出す目安（毎秒 ${LINT_RATE}回を超える）を超えています。`
      : r.rate === LINT_RATE
        ? `1秒あたり ${fmtS(r.rate)}回は、gateway lint-points が注意を出す目安（毎秒 ${LINT_RATE}回を超える）ちょうどで、まだ注意は出ません。`
        : "";
  const product =
    r.per === PRODUCT_BLOCK_DEFAULT
      ? `${PRODUCT_BLOCK_DEFAULT}個は facility-point-gateway の既定の数です。`
      : "";
  return `${head}${product}${busy}${lint}`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const BULK_WORDS: readonly [string, string][] = [
  [
    "保持レジスタ",
    "機器の中で、値を入れておく 16ビットの入れ物（1-4 のレジスタ）の表の1つです。要求では、何番のアドレスから何個読むかを指定します。",
  ],
  [
    "1周",
    "読む点を、ゲートウェイがひととおり読むことです。facility-point-gateway は、同じ機器への要求を1つずつ送り、返事を待ってから次を送ります。",
  ],
  [
    "例外 03",
    "16進の 03。機器が「要求の中の値（ここでは読む数）が使えない」と返す返事です。値は入っていません。",
  ],
  [
    "facility-point-gateway",
    `この道場で例にしているゲートウェイの製品です。同じ機器の続き番号の点を1回の要求で読み、1回の数は gateway.yaml の max_block_registers（既定 ${PRODUCT_BLOCK_DEFAULT}、${MAX_READ_REGISTERS} まで）で決めます。番号の間が空いた点は、別の要求にします。点の一覧を確かめる gateway lint-points は、1台に毎秒 ${LINT_RATE}回を超える要求を出す設定に、周期を延ばすか、1回の要求で読む数を増やすよう勧めます。`,
  ],
];

export const BULK_NOTE = `この画面では、何個読んでも返事まで ${SECONDS}秒とします（実際には、数が多いほど少し長くなります）。`;

export const BULK_DONE = `1回の要求で読む数を増やすと、要求の数と1周の時間が減りました。ただし、1回で読める数には上限があり、超えた要求には値が返りませんでした。`;

// ---------------------------------------------------------------- figures

/** The 予想 figure: the premises, not the round's length. */
export function predictFacts(v: BulkVariant): string[] {
  return [
    `読む点: ${PANEL.short} の保持レジスタ ${v.points}個（続き番号）`,
    `間隔: ${v.interval}秒ごと`,
    "1回の要求で: 1個",
    `返事まで: 1回 ${SECONDS}秒`,
    "送り方: 1つずつ、返事を待ってから次",
  ];
}

/** The 確認 figure: the question's premises. */
export const CHECK_FACTS: readonly string[] = [
  "読む点: 制御盤の保持レジスタ アドレス 0〜299（続き番号の300個）",
  "間隔: 5秒ごと",
  `返事まで: 1回 ${SECONDS}秒`,
];

export function bulkSheetStage(v: BulkVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）: ゲートウェイと制御盤",
      "",
      ...predictFacts(v).map((f) => `- ${f}`),
    ].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の制御盤", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function bulkSheetTouch(): string {
  const rounds = PER_STEPS.map((p) => touchRound(p));
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...BULK_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ゲートウェイ → LAN → ${PANEL.name}（${PANEL.host}:${PANEL.port}）。保持レジスタ ${TOUCH_POINTS}個（アドレス 0〜${TOUCH_POINTS - 1}）、${TOUCH_INTERVAL}秒ごと、返事まで 1回 ${SECONDS}秒。`,
    "",
    `${BULK_NOTE}`,
    "",
    `操作: 1回に読む数（${PER_STEPS.join("・")}）の −／＋ と「1周読む」。読むと「要求」の行と結果の表が出ます。要求の行の例: ${requestText(PER_STEPS[1])}`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...rounds.map(
      (r) =>
        `- ${r.per}個ずつ: ${roundRows(r)
          .map(([a, b]) => `${a} ${b}`)
          .join("／")}。「${roundFeedback(r)}」`,
    ),
    `- 全部終えると: 「${BULK_DONE}」`,
  ].join("\n");
}
