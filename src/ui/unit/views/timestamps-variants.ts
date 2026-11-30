import { formatGap, isoWithOffset, threeTimes, threeTimesIso, tsGapSeconds } from "../../../engine";

/**
 * Unit 5-2 「3つの時刻」: one value read over OPC UA waits in the outbox while the line to
 * the cloud (区間C) is cut. The learner changes the wait and sees the three times move, then
 * says for three ways of reading whether the device's own time comes with the value.
 * Every time and gap comes from src/engine/timestamps.ts; only the inputs are written here.
 *
 * BACnet's ReadProperty is left out of the cards until ASHRAE 135 is checked in the
 * original (curriculum E-2).
 */

export interface TimesVariantInput {
  id: string;
  holdout?: boolean;
  point: string;
  /** When the gateway read the value (UTC ms) and the site's UTC offset. */
  readAt: number;
  offsetMin: number;
  /** Seconds between the value's last change (SourceTimestamp) and the read. */
  sourceAgeS: number;
  /** Minutes the value waited in the outbox in the question. */
  delay: number;
}

/** Seconds the send itself takes once the line is back. */
export const SEND_S = 2;

/** The waits the −／＋ steps through, in minutes. */
export const WAITS = [0, 10, 30, 60, 90] as const;

export const TIMES_VARIANT_INPUTS: readonly TimesVariantInput[] = [
  {
    id: "5-2-a",
    point: "冷水出口温度",
    readAt: Date.UTC(2026, 10, 30, 1, 5, 0),
    offsetMin: 540,
    sourceAgeS: 30,
    delay: 60,
  },
  {
    id: "5-2-b",
    point: "冷却水入口温度",
    readAt: Date.UTC(2026, 10, 30, 5, 20, 0),
    offsetMin: 540,
    sourceAgeS: 45,
    delay: 30,
  },
  {
    id: "5-2-h",
    holdout: true,
    point: "冷水入口温度",
    readAt: Date.UTC(2026, 11, 1, 0, 40, 0),
    offsetMin: 540,
    sourceAgeS: 20,
    delay: 90,
  },
];

export type TimesVariant = TimesVariantInput;
export const TIMES_VARIANTS: readonly TimesVariant[] = TIMES_VARIANT_INPUTS;

export interface TimeRow {
  key: "source_ts" | "gateway_ts" | "received_ts";
  /** Who puts the time on. */
  who: string;
  iso: string;
  /** HH:MM:SS on screen. */
  clock: string;
  /** Relative to gateway_ts, as text: 「読んだ時刻から −30秒」; gateway_ts itself says it is the reference. */
  fromRead: string;
}

/** The three times of the value after waiting `wait` minutes in the outbox. */
export function timeRows(v: TimesVariant, wait: number): TimeRow[] {
  const t = threeTimesIso(threeTimes(v.readAt, v.sourceAgeS, wait, SEND_S), v.offsetMin);
  const rows: [TimeRow["key"], string, string][] = [
    ["source_ts", "装置が付けた（SourceTimestamp）", t.source_ts ?? ""],
    ["gateway_ts", "ゲートウェイが読んだ", t.gateway_ts],
    ["received_ts", "クラウドが受けた", t.received_ts],
  ];
  return rows.map(([key, who, iso]) => ({
    key,
    who,
    iso,
    clock: iso.slice(11, 19),
    fromRead:
      key === "gateway_ts"
        ? "ほかの時刻をはかる基準"
        : `読んだ時刻から ${formatGap(tsGapSeconds(t.gateway_ts, iso))}`,
  }));
}

export const timesVars = (v: TimesVariant): Record<string, string> => ({
  point: v.point,
  delay: String(v.delay),
  gap: formatGap(tsGapSeconds(timeRows(v, v.delay)[1]?.iso ?? "", timeRows(v, v.delay)[2]?.iso ?? "")),
});

/** The 確認's scene (fixed text, no placeholders): read at 10:05:00 JST, 60 minutes in the outbox. */
export const CHECK_SCENE = {
  readAt: Date.UTC(2026, 10, 30, 1, 5, 0),
  offsetMin: 540,
  wait: 60,
} as const;

export function checkTimes(): { read: string; received: string } {
  const t = threeTimesIso(
    threeTimes(CHECK_SCENE.readAt, null, CHECK_SCENE.wait, SEND_S),
    CHECK_SCENE.offsetMin,
  );
  return { read: t.gateway_ts.slice(11, 19), received: t.received_ts.slice(11, 19) };
}

export const readClock = (v: TimesVariant) => isoWithOffset(v.readAt, v.offsetMin).slice(11, 19);

/** Whether the device's own time comes with the value. */
export type Brings = "date" | "none" | "uptime";

export const BRINGS_LABEL: Record<Brings, string> = {
  date: "日時が来る",
  none: "時刻は来ない",
  uptime: "起動からの時間が来る",
};

export interface TsCard {
  key: "opcua" | "modbus" | "trap";
  proto: string;
  brings: Brings;
  /** Said once picked right. */
  note: string;
}

export const TS_CARDS: readonly TsCard[] = [
  {
    key: "opcua",
    proto: "OPC UA の Read",
    brings: "date",
    note: "OPC UA の値（DataValue）には、値の出どころが付けた SourceTimestamp と、サーバーが付けた ServerTimestamp が入ります。SourceTimestamp を source_ts にできます。",
  },
  {
    key: "modbus",
    proto: "Modbus の読み取り（FC03）",
    brings: "none",
    note: "FC03 の応答は、機能コード・バイト数・レジスタの値で、時刻の欄はありません。source_ts はなく、ゲートウェイが読んだ時刻（gateway_ts）を使います。",
  },
  {
    key: "trap",
    proto: "SNMP の Trap",
    brings: "uptime",
    note: "Trap の1つ目の変数は sysUpTime.0 で、機器の管理部が起動してからの時間（1/100秒）です。日時ではないので、ゲートウェイに届いた時刻を gateway_ts にします。",
  },
];

export interface TimesProgress {
  wait: number;
  /** The wait reached the question's delay. */
  waited: boolean;
  /** Cards answered right, in order. */
  sorted: TsCard["key"][];
  current: TsCard | null;
  last: { card: TsCard; right: boolean } | null;
  done: boolean;
}

const isBrings = (x: unknown): x is Brings => x === "date" || x === "none" || x === "uptime";

/** The wait, the cards and the tasks done, from `wait` and `brings` actions (read defensively). */
export function timesProgress(
  actions: readonly Record<string, unknown>[],
  v: Pick<TimesVariant, "delay">,
): TimesProgress {
  let wait = 0;
  let waited = false;
  const sorted: TsCard["key"][] = [];
  let last: TimesProgress["last"] = null;
  const cur = () => (waited ? (TS_CARDS.find((c) => !sorted.includes(c.key)) ?? null) : null);
  for (const a of actions) {
    if (a.action === "wait" && typeof a.wait === "number" && (WAITS as readonly number[]).includes(a.wait)) {
      wait = a.wait;
      if (wait === v.delay) waited = true;
    } else if (a.action === "brings" && isBrings(a.pick)) {
      const c = cur();
      if (!c || a.card !== c.key) continue;
      const right = a.pick === c.brings;
      if (right) sorted.push(c.key);
      last = { card: c, right };
    }
  }
  const current = cur();
  return { wait, waited, sorted, current, last, done: waited && current === null };
}

export function bringsFeedback(last: NonNullable<TimesProgress["last"]>): string {
  if (last.right) return `そうです。${last.card.note}`;
  return `${last.card.proto}の返事に何が入っているかを考えて、もう一度選びましょう。`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const TIMES_WORDS: readonly [string, string][] = [
  [
    "source_ts",
    "機器（値の出どころ）が値に付けた時刻です。OPC UA では SourceTimestamp で、値か状態が最後に変わった時刻を表します。",
  ],
  ["gateway_ts", "ゲートウェイが値を手にした時刻です。読んだ時刻、Trap ならゲートウェイに届いた時刻です。"],
  ["received_ts", "クラウドが受けた時刻です。outbox で待った分だけ遅れます。"],
];

export const waitTaskText = (v: TimesVariant) => ({
  title: `outbox で待った時間を ${v.delay}分にする`,
  done: `received_ts だけが、読んだ時刻から ${timesVars(v).gap} あとになりました。source_ts と gateway_ts は動きません。`,
});

/** Shown when everything is done (the 用語's word appears here first, L-013). */
export const TIMES_DONE =
  "値が生まれた・読まれた時刻が source_ts・gateway_ts、クラウドに着いた時刻が received_ts です。";

/** The 触る screen as text for `npm run sheet`. */
export function timesSheetTouch(v: TimesVariant): string {
  const start = timeRows(v, 0);
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...TIMES_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ゲートウェイが冷凍機 R-1 の${v.point}を OPC UA で読みました。3つの時刻が表で出ます（最初は outbox で待った時間 0分）: ${start.map((r) => `${r.key} ${r.clock}（${r.who}、${r.fromRead}）`).join("、")}。−／＋ で待った時間を ${WAITS.join("・")}分と変えられます。`,
    "",
    "ためすこと（この順）:",
    "",
    `1. ${waitTaskText(v).title} → 「${waitTaskText(v).done}」`,
    `2. カードが1枚ずつ出ます。「機器が付けた時刻は、値と一緒に来る？」に ${Object.values(BRINGS_LABEL).join("／")} から選びます。違うときは「（そのやりとり）の返事に何が入っているかを考えて、もう一度選びましょう。」と返ります。合うと次の文が出ます。`,
    ...TS_CARDS.map((c) => `   - ${c.proto} → 「そうです。${c.note}」`),
    "",
    `全部終えると: 「${TIMES_DONE}」`,
  ].join("\n");
}
