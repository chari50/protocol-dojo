import {
  backoffSleeps,
  distinctHosts,
  exceptionHex,
  holdSeconds,
  type LineDevice,
  roundWaits,
  type SerialReply,
  serialRead,
} from "../../../engine";

/**
 * Unit 3-4 「変換器の先の電力量計を読み分ける」: three meters on one RS-485 line behind the
 * Modbus-TCP to serial converter CV-1. The learner turns the unit identifier and reads; who
 * answers (a meter, or the converter with exception 0B) comes from src/engine/serial.ts, as
 * does how long the next read waits behind a meter that does not answer.
 *
 * Devices are 5-5's, with 5-5's assignments (L-035・L-063): CV-1 at 192.0.2.50:502 with
 * PM-21 (unit 1), PM-22 (unit 2), PM-23 (unit 3) behind it; PM-5〜PM-7 are Modbus-TCP meters
 * on the LAN at 192.0.2.35〜.37. 有効電力 is an input register, as in 5-5.
 *
 * Timing follows facility-point-gateway: devices sharing one host:port share one connection
 * and are read one at a time (ModbusConfig, modbus/client.py); a read that gets no answer
 * takes retries + 1 attempts of timeout_s (defaults 2 and 5.0). The line's own speed is not
 * given (curriculum: the RS-485 / MS/TP speeds are not confirmed), only "slow, and one at a time".
 */

export const PORT = 502;
export const CONVERTER = { name: "変換器 CV-1", short: "CV-1", host: "192.0.2.50" } as const;
/** facility-point-gateway's defaults (config/models.py ModbusDeviceConfig). */
export const TIMEOUT_S = 5.0;
export const RETRIES = 2;
export const HOLD_S = holdSeconds(TIMEOUT_S, RETRIES);
/** The sleeps before each retry (_client_retry.py: min(2**attempt, 5)), with the link held. */
export const BACKOFF_S = backoffSleeps(RETRIES);

export interface Meter {
  name: string;
  short: string;
  /** Behind CV-1: its station number (= the unit identifier to send). */
  unitId?: number;
  /** On the LAN: its own IP address. */
  host?: string;
  /** 有効電力 in kW, what the meter answers. */
  kw: number;
}

export const LINE_METERS: readonly Meter[] = [
  { name: "電力量計 PM-21", short: "PM-21", unitId: 1, kw: 15.2 },
  { name: "電力量計 PM-22", short: "PM-22", unitId: 2, kw: 8.6 },
  { name: "電力量計 PM-23", short: "PM-23", unitId: 3, kw: 21.0 },
];

export const DIRECT_METERS: readonly Meter[] = [
  { name: "電力量計 PM-5", short: "PM-5", host: "192.0.2.35", kw: 0 },
  { name: "電力量計 PM-6", short: "PM-6", host: "192.0.2.36", kw: 0 },
  { name: "電力量計 PM-7", short: "PM-7", host: "192.0.2.37", kw: 0 },
];

/** Where the gateway sends a request for the meter. */
export const hostOf = (m: Meter): string => m.host ?? CONVERTER.host;

/** The meter the touch screen switches off. */
export const SWITCHABLE = "PM-22";

export const lineDevices = (off: boolean): LineDevice[] =>
  LINE_METERS.map((m) => ({
    name: m.short,
    unitId: m.unitId ?? 0,
    answers: !(off && m.short === SWITCHABLE),
  }));

const meterByShort = (short: string) => LINE_METERS.find((m) => m.short === short);

// ---------------------------------------------------------------- 予想

export interface SerialVariant {
  id: string;
  holdout?: boolean;
  /** The three meters the 予想 reads. */
  meters: readonly Meter[];
}

const line = (...shorts: string[]) => shorts.map((s) => LINE_METERS.find((m) => m.short === s) as Meter);
const direct = (...shorts: string[]) => shorts.map((s) => DIRECT_METERS.find((m) => m.short === s) as Meter);

export const SERIAL_VARIANTS: readonly SerialVariant[] = [
  { id: "3-4-a", meters: line("PM-21", "PM-22", "PM-23") },
  { id: "3-4-b", meters: direct("PM-5", "PM-6", "PM-7") },
  { id: "3-4-h", holdout: true, meters: [...line("PM-21", "PM-22"), ...direct("PM-5")] },
];

/** How many different IP addresses the gateway sends to for the version (engine). */
export const hostCount = (v: SerialVariant): number => distinctHosts(v.meters.map(hostOf));

const ways = (n: number) => `${n}通り`;

export function serialVars(v: SerialVariant): Record<string, string> {
  const right = hostCount(v);
  const others = [1, 2, 3].filter((n) => n !== right);
  const behind = v.meters.filter((m) => m.unitId !== undefined);
  const onLan = v.meters.filter((m) => m.host);
  const why = [
    behind.length
      ? `${behind.map((m) => m.short).join("・")} は RS-485 の線の先にいて IP アドレスを持たず、ゲートウェイは${CONVERTER.name}（${CONVERTER.host}）の ${PORT} 番に要求を送ります。`
      : "",
    onLan.length
      ? `${onLan.map((m) => `${m.short}（${m.host}）`).join("・")} は LAN に直接つながる Modbus-TCP の機器で、自分の IP アドレスを持ちます。`
      : "",
  ].join("");
  return {
    wrong1: ways(others[0] ?? 0),
    right: ways(right),
    wrong2: ways(others[1] ?? 0),
    answer: `${ways(right)}です。${why}`,
  };
}

// ---------------------------------------------------------------- 触る

export const UNIT_MIN = 1;
export const UNIT_MAX = 5;

export interface ReadResult {
  unit: number;
  off: boolean;
  reply: SerialReply;
}

export interface SerialProgress {
  unit: number;
  off: boolean;
  last: ReadResult | null;
  round: { off: boolean } | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export type TaskKey = "pm21" | "pm23" | "absent" | "round";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  { key: "pm21", label: "PM-21 の有効電力を読む", doneText: "PM-21 が答えました。" },
  { key: "pm23", label: "PM-23 の有効電力を読む", doneText: "PM-23 が答えました。" },
  { key: "absent", label: "線にいない番号で読む", doneText: "変換器が例外 0B を返しました。" },
  {
    key: "round",
    label: `${SWITCHABLE} の電源を切って、3台を順に読む`,
    doneText: "答えない1台のぶん、ほかの読み取りが遅れました。",
  },
];

const intIn = (x: unknown, lo: number, hi: number): number | null =>
  typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null;

/** The 触る state, replayed from sim_actions (read defensively). */
export function serialProgress(actions: readonly Record<string, unknown>[]): SerialProgress {
  let unit = UNIT_MIN;
  let off = false;
  let last: ReadResult | null = null;
  let round: SerialProgress["round"] = null;
  const tasks: Record<TaskKey, boolean> = { pm21: false, pm23: false, absent: false, round: false };
  for (const a of actions) {
    if (a.action === "unit") {
      const u = intIn(a.to, UNIT_MIN, UNIT_MAX);
      if (u !== null) unit = u;
    } else if (a.action === "power" && typeof a.off === "boolean") off = a.off;
    else if (a.action === "read") {
      const reply = serialRead(lineDevices(off), unit);
      last = { unit, off, reply };
      round = null;
      if (reply.kind === "value" && reply.device === "PM-21") tasks.pm21 = true;
      if (reply.kind === "value" && reply.device === "PM-23") tasks.pm23 = true;
      if (reply.kind === "exception" && !LINE_METERS.some((m) => m.unitId === unit)) tasks.absent = true;
    } else if (a.action === "round") {
      round = { off };
      last = null;
      if (off) tasks.round = true;
    }
  }
  return { unit, off, last, round, tasks, done: Object.values(tasks).every(Boolean) };
}

/** The request line, as the learner reads it. */
export const requestText = (unit: number): string =>
  `${CONVERTER.host}:${PORT}・ユニットID ${unit}・機能コード 04・アドレス 0（有効電力）`;

/** The reply line. */
export function replyText(r: ReadResult): string {
  if (r.reply.kind === "value") {
    const m = meterByShort(r.reply.device);
    return `${r.reply.device} から: 有効電力 ${m?.kw.toFixed(1)} kW`;
  }
  return `${CONVERTER.short} から: 例外 ${exceptionHex(r.reply.code)}`;
}

/** Said under the reply. */
export function readFeedback(r: ReadResult): string {
  if (r.reply.kind === "value")
    return `ユニットID ${r.unit} の要求に、局番 ${r.unit} の ${r.reply.device} が答えました。宛先は3台とも同じ ${CONVERTER.host}:${PORT} です。要求の中の番号を変えると、答える電力量計が変わります。`;
  const there = LINE_METERS.find((m) => m.unitId === r.unit);
  if (there)
    return `${there.short} が答えないので、${CONVERTER.short} が例外 0B（線の先の機器から返事がなかった）を返しました。返事は、${CONVERTER.short} が線の先の返事を待ったあとに来ます。`;
  return `この線に、局番 ${r.unit} の機器はいません。${CONVERTER.short} が線の先の返事を待ったあと、例外 0B（線の先の機器から返事がなかった）を返しました。0B を返さずに黙る変換器もあります。`;
}

/** One round over the line: who answers and who waits behind a meter that does not (engine). */
export function roundRows(off: boolean): [string, string][] {
  return roundWaits(lineDevices(off), TIMEOUT_S, RETRIES).map((s) => {
    if (!s.answers) return [s.name, "返事なし。変換器は 0B を返し、ゲートウェイは送り直す"];
    if (s.waitedS > 0) return [s.name, `${SWITCHABLE} が終わるまで要求を送らず、遅れて読む`];
    return [s.name, "返事あり"];
  });
}

const after = LINE_METERS.filter((m) => m.short !== SWITCHABLE).at(-1)?.short ?? "";
const attempts = RETRIES + 1;

export const roundFeedback = (off: boolean): string =>
  off
    ? `${SWITCHABLE} の読み取りが終わるまで、この製品は同じ変換器の先の ${after} に要求を送りません。${CONVERTER.short} は線の先の返事を待ってから 0B を返し、ゲートウェイはこれを ${attempts} 回くり返し、あいだに ${BACKOFF_S.map((b) => `${b} 秒`).join("・")}休むので、${CONVERTER.short} の待ちの ${attempts} 回分と休みの分、遅れます。返事がまったく来ない変換器なら、facility-point-gateway の既定で1回 ${TIMEOUT_S.toFixed(1)} 秒を ${attempts} 回（最初の1回と送り直し ${RETRIES} 回）待ち、あいだの休み（${BACKOFF_S.map((b) => `${b} 秒`).join("・")}）を足して、少なくとも ${HOLD_S} 秒遅れます。`
    : `3台とも答えました。線の上では1台ずつしか話せないので、この製品も同じ変換器の先の機器には1つずつ要求を送ります。次は ${SWITCHABLE} の電源を切って読んでみましょう。`;

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const SERIAL_WORDS: readonly [string, string][] = [
  [
    "RS-485 の線",
    "電力量計などを1本の線に数珠つなぎにする通信の線です（シリアル）。この線の上では、Modbus の機器は Modbus RTU という形で話します。線の先の機器は IP アドレスを持ちません。",
  ],
  [
    "変換器",
    `LAN の Modbus-TCP と、RS-485 の線をつなぐ箱です。LAN の側に IP アドレスを1つ持ち、${PORT} 番で受けた要求を、線の形式に詰め替えて流します。`,
  ],
  [
    "局番",
    "線の先の機器ごとに、機器の側で設定する番号です。同じ線の中で重ならないように決めます。ゲートウェイの設定では unit_id 欄に書きます。",
  ],
  [
    "例外 0B",
    "16進の 0B（ゼロ・ビー、10進の 11）。変換器が「線の先の機器から返事がなかった」と知らせる返事です。返さずに黙る変換器もあります。",
  ],
  [
    "facility-point-gateway",
    "この道場で例にしているゲートウェイの製品です。機器ごとに host（IP アドレス）・port・unit_id を gateway.yaml という設定ファイルに書きます。host と port が同じ機器は1つの接続を使い、要求を1つずつ送ります。",
  ],
];

export const SERIAL_DONE =
  "同じ 192.0.2.50:502 に送っても、要求の中の番号を変えると、答える電力量計が変わりました。線に答えない機器が1台あると、同じ線のほかの機器の読み取りも遅れました。";

/**
 * The figure of a set of meters as text lines. `bare` (the 予想) leaves out IP addresses
 * and station numbers: the question asks how many IP addresses, so the figure must not show them.
 */
export function metersText(meters: readonly Meter[], bare = false): string[] {
  const behind = meters.filter((m) => m.unitId !== undefined);
  const onLan = meters.filter((m) => m.host);
  return [
    ...(behind.length
      ? [
          `- ゲートウェイ → LAN → ${bare ? CONVERTER.name : `${CONVERTER.name}（${CONVERTER.host}:${PORT}）`} → RS-485 の線 → ${behind
            .map((m) => (bare ? m.short : `${m.short}（局番 ${m.unitId}）`))
            .join("・")}`,
        ]
      : []),
    ...(bare
      ? onLan.length
        ? [`- ゲートウェイ → LAN → ${onLan.map((m) => m.short).join("・")}（Modbus-TCP）`]
        : []
      : onLan.map((m) => `- ゲートウェイ → LAN → ${m.short}（${m.host}:${PORT}、Modbus-TCP）`)),
  ];
}

export function serialSheetStage(v: SerialVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）: 読む電力量計3台のつながり",
      "",
      ...metersText(v.meters, true),
    ].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の電力量計のつながり", "", ...metersText(LINE_METERS)].join(
    "\n",
  );
}

/** The 触る screen as text for `npm run sheet`. */
export function serialSheetTouch(): string {
  const reads = [1, 3, 4].map((u) => ({ unit: u, off: false, reply: serialRead(lineDevices(false), u) }));
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SERIAL_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "画面の図:",
    "",
    ...metersText(LINE_METERS),
    "",
    `操作: ユニットID（${UNIT_MIN}〜${UNIT_MAX}）の −／＋、「読む」、「${SWITCHABLE} の電源を切る」（押すと「入れる」に変わる）、「3台を順に読む」。読むと「要求」と「返事」の行が出ます。要求の行の例: ${requestText(2)}`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...reads.map((r) => `- ユニットID ${r.unit} で読む: 返事「${replyText(r)}」。「${readFeedback(r)}」`),
    `- ${SWITCHABLE} の電源を切ってユニットID 2 で読む: 返事「${replyText({ unit: 2, off: true, reply: serialRead(lineDevices(true), 2) })}」。「${readFeedback({ unit: 2, off: true, reply: serialRead(lineDevices(true), 2) })}」`,
    `- 電源を入れたまま3台を順に読む: ${roundRows(false)
      .map(([n, t]) => `${n}：${t}`)
      .join("／")}。「${roundFeedback(false)}」`,
    `- ${SWITCHABLE} の電源を切って3台を順に読む: ${roundRows(true)
      .map(([n, t]) => `${n}：${t}`)
      .join("／")}。「${roundFeedback(true)}」`,
    `- 全部終えると: 「${SERIAL_DONE}」`,
  ].join("\n");
}
