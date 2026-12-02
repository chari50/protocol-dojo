import {
  attemptsFor,
  attemptTimeline,
  exceptionFunctionCode,
  giveUpSeconds,
  hexByte,
  PRODUCT_RETRIES,
  PRODUCT_TIMEOUT_S,
  type ReadCase,
  readFunctionCode,
  readQuality,
  requestsSent,
  sentValue,
} from "../../../engine";

/**
 * Unit 2-6 「返事がない・断られた・エラーが返った」: one Modbus-TCP power meter read by
 * facility-point-gateway. The learner changes how the meter behaves and reads once; how many
 * attempts, how long until the gateway gives up, the audit line and the item sent come from
 * src/engine/readfail.ts.
 *
 * The meter PM-14 (192.0.2.160, unit id 1) is this unit's own and is used again by 4-5's
 * 確認 with the same point (L-035・L-063): 有効電力, holding registers 10・11, float32.
 *
 * Product facts are from facility-point-gateway: modbus/client.py (codes 01–03 fail in one
 * attempt and their error is str(ExceptionResponse) with no prefix; ConnectionError("could
 * not connect to host:port")), _client_retry.py (retries + 1 attempts, min(2**n, 5) s sleeps,
 * "timeout after 5.0s", format_comm_error), mapping.py (comm_error, value None), audit.py.
 * pymodbus prints ExceptionResponse(dev_id=…, function_code=<decimal>, exception_code=…)
 * (checked for 5-5, L-067).
 */

export const METER = {
  name: "電力量計 PM-14",
  short: "PM-14",
  host: "192.0.2.160",
  port: 502,
  unitId: 1,
  tag: "PM-14.KW",
} as const;
/** The point read: 有効電力 at holding registers 10・11 (float32). */
export const POINT = { label: "有効電力", address: 10, unit: "kW", reading: 12.3 } as const;
/** The address a mistaken points.csv row asks for (the meter has nothing there). */
export const WRONG_ADDRESS = 100;
/** Seconds a reply (value or exception) takes on screen (example figure, as 2-5). */
export const REPLY_S = 0.05;

const fmtS = (s: number): string => String(Number(s.toFixed(3)));
const target = `${METER.host}:${METER.port}`;

// ---------------------------------------------------------------- 予想

export interface ReadfailVariant {
  id: string;
  holdout?: boolean;
  case: ReadCase;
  /** How the meter behaves, as the question says it. */
  what: string;
  /** The figure's line on the meter. */
  scene: string;
}

export const READFAIL_VARIANTS: readonly ReadfailVariant[] = [
  {
    id: "2-6-a",
    case: { kind: "silent" },
    what: "要求に返事をしない",
    scene: "PM-14 の様子: 接続はできるが、要求を受け取っても何も返さない",
  },
  {
    id: "2-6-b",
    case: { kind: "exception", code: 2 },
    what: "例外 02 を返す",
    scene: "PM-14 の様子: 要求に、例外 02（その機器で使えないアドレス）を返す",
  },
  {
    id: "2-6-h",
    holdout: true,
    case: { kind: "exception", code: 4 },
    what: "例外 04 を返す",
    scene: "PM-14 の様子: 要求に、例外 04（機器の中で処理に失敗した）を返す",
  },
];

const times = (n: number): string => `${n}回`;

export function readfailVars(v: ReadfailVariant): Record<string, string> {
  const right = requestsSent(v.case);
  const others = [1, 2, 3].filter((n) => n !== right);
  const answer =
    v.case.kind === "silent"
      ? `${times(right)}です。返事がないのは一時の不調でも起きるので、facility-point-gateway は最初の1回に加えて、retries の ${PRODUCT_RETRIES}回まで送り直します。${PRODUCT_TIMEOUT_S}秒待つたびに、1秒・2秒休んでから送ります。`
      : v.case.code === 2
        ? `${times(right)}です。例外 02 は、PM-14 が要求を受け取ったうえで「そのアドレスは使えない」と答えたものです。送り直しても同じ答えなので、facility-point-gateway は送り直しません。`
        : `${times(right)}です。例外 04 は、機器の中で起きた失敗で、時間をおけば読めることもあるので、facility-point-gateway は送り直します。送り直さないのは、例外 01〜03 のときです。`;
  return {
    what: v.what,
    right: times(right),
    w1: times(others[0] ?? 1),
    w2: times(others[1] ?? 2),
    answer,
  };
}

// ---------------------------------------------------------------- 触る

export type StateKey = "ok" | "refused" | "silent" | "exc02";

export interface MeterState {
  key: StateKey;
  /** The knob's label. */
  label: string;
  case: ReadCase;
}

export const STATES: readonly MeterState[] = [
  { key: "ok", label: "ふだんどおり", case: { kind: "ok" } },
  { key: "refused", label: "502番が閉じた", case: { kind: "refused" } },
  { key: "silent", label: "返事をしない", case: { kind: "silent" } },
  { key: "exc02", label: "番地の誤り", case: { kind: "exception", code: 2 } },
];

export interface ReadResult {
  state: MeterState;
  attempts: number;
  requests: number;
  /** Seconds each attempt starts at. */
  starts: number[];
  giveUp: number;
  quality: "good" | "comm_error";
  value: number | null;
  /** The audit line's error (null when the read worked). */
  error: string | null;
  address: number;
}

/** The register address the read asks for in a state. */
const addressOf = (s: MeterState): number => (s.key === "exc02" ? WRONG_ADDRESS : POINT.address);

/** The audit log's error, written as facility-point-gateway writes it (_client_retry.format_comm_error). */
export function auditError(s: MeterState): string | null {
  const c = s.case;
  const wrap = (detail: string) =>
    `modbus device '${METER.short}' at ${target}: all read attempts failed (${detail}); next step: check the device is powered and ${target} is reachable from this gateway, then review the address and timeout_s in gateway.yaml`;
  if (c.kind === "ok") return null;
  if (c.kind === "refused") return wrap(`ConnectionError: could not connect to ${target}`);
  if (c.kind === "silent") return wrap(`timeout after ${PRODUCT_TIMEOUT_S.toFixed(1)}s`);
  const fc = exceptionFunctionCode(readFunctionCode("holding_register"));
  const pdu = `ExceptionResponse(dev_id=${METER.unitId}, function_code=${fc}, exception_code=${c.code})`;
  return attemptsFor(c) === 1 ? pdu : wrap(`ModbusException: Modbus Error: ${pdu}`);
}

/** One read of the meter in a state (engine). */
export function readOnce(s: MeterState): ReadResult {
  const c = s.case;
  return {
    state: s,
    attempts: attemptsFor(c),
    requests: requestsSent(c),
    starts: attemptTimeline(c, PRODUCT_TIMEOUT_S, PRODUCT_RETRIES, REPLY_S).map((a) => a.at),
    giveUp: giveUpSeconds(c, PRODUCT_TIMEOUT_S, PRODUCT_RETRIES, REPLY_S),
    quality: readQuality(c),
    value: sentValue(c, POINT.reading),
    error: auditError(s),
    address: addressOf(s),
  };
}

/** The audit line (audit.jsonl), keys as audit.py writes them; ts left out. */
export function auditLine(r: ReadResult): string {
  return `{"event": "read", "protocol": "modbus", "device": "${METER.short}", "register_kind": "holding_register", "address": ${r.address}, "ok": ${r.error === null}, "error": ${r.error === null ? "null" : JSON.stringify(r.error)}}`;
}

/** The json_v1 item's value and quality (the rest of the item left out). */
export function itemLine(r: ReadResult): string {
  return `{"tag_name": "${METER.tag}", "value": ${r.value === null ? "null" : r.value}, "unit": "${POINT.unit}", "quality": "${r.quality}"}`;
}

/** The result rows: [label, text]. */
export function readRows(r: ReadResult): [string, string][] {
  const refused = r.state.case.kind === "refused";
  const tries = refused
    ? `${r.attempts}回（要求は ${r.requests}回）`
    : r.attempts === 1
      ? `${r.attempts}回（要求は ${r.requests}回）`
      : `${r.attempts}回（要求は ${r.requests}回。間に 1秒・2秒休む）`;
  const rows: [string, string][] = [
    [refused ? "接続をためした回数" : "ためした回数", tries],
    ["ためした時刻", r.starts.map((s) => `${fmtS(s)}秒`).join("・")],
    [r.error === null ? "値が届くまで" : "あきらめるまで", `${fmtS(r.giveUp)}秒`],
  ];
  return rows;
}

/** Said under the result. */
export function readFeedback(r: ReadResult): string {
  const k = r.state.key;
  const sent = "送る1件は value が null、quality が comm_error です。";
  if (k === "ok")
    return `${METER.short} は1回で値を返しました。送る1件は value が ${POINT.reading}、quality が good です。監査ログの ok は true です。`;
  if (k === "refused")
    return `${METER.short} の 502 番への接続が断られ、要求は1つも出ませんでした。ゲートウェイは 1秒・2秒休んで ${r.attempts}回まで接続をためし、${fmtS(r.giveUp)}秒ほどであきらめました。error は could not connect の1行です。${sent}`;
  if (k === "silent")
    return `接続はでき、要求も送ったのに、返事がありません。${PRODUCT_TIMEOUT_S}秒ずつ ${r.attempts}回待ち、間に 1秒・2秒休んで、${fmtS(r.giveUp)}秒であきらめました。error は timeout after ${PRODUCT_TIMEOUT_S.toFixed(1)}s の1行です。${sent}`;
  const read = readFunctionCode("holding_register");
  const fc = exceptionFunctionCode(read);
  return `points.csv の address が ${WRONG_ADDRESS} で、${METER.short} にない番地でした。${METER.short} は要求に答え、例外 02 を返しました（exception_code=2）。送り直しても同じ答えなので、ゲートウェイは1回であきらめました。error は、ほかの2つの失敗と違って「modbus device '${METER.short}' at …: all read attempts failed」の書き出しが付かず、機器の返事 ExceptionResponse(…) の1行だけです。function_code=${fc} は、保持レジスタを読む要求の番号 ${read} に、例外の印の ${fc - read} を足した数です（くわしくは 3-2）。dev_id=${METER.unitId} は電力量計のユニットID（1-7）です。${sent}quality の名前は comm_error ですが、この回は通信は通っています。直す所は points.csv です。`;
}

export type TaskKey = "refused" | "silent" | "exc02";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  {
    key: "refused",
    label: "502 番が閉じているときに読む",
    doneText: "接続ができず、要求は出ませんでした。",
  },
  {
    key: "silent",
    label: "返事をしないときに読む",
    doneText: `あきらめるまで ${fmtS(giveUpSeconds({ kind: "silent" }))}秒かかりました。`,
  },
  {
    key: "exc02",
    label: "番地を誤ったときに読む",
    doneText: "1回であきらめました。",
  },
];

export interface ReadfailProgress {
  step: number;
  last: ReadResult | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

/** The 触る state, replayed from sim_actions (read defensively). */
export function readfailProgress(actions: readonly Record<string, unknown>[]): ReadfailProgress {
  let step = 0;
  let last: ReadResult | null = null;
  const tasks: Record<TaskKey, boolean> = { refused: false, silent: false, exc02: false };
  for (const a of actions) {
    if (a.action === "state") {
      const to = a.to;
      if (typeof to === "number" && Number.isInteger(to) && to >= 0 && to < STATES.length) step = to;
    } else if (a.action === "read") {
      const s = STATES[step] ?? STATES[0];
      if (!s) continue;
      last = readOnce(s);
      if (s.key !== "ok") tasks[s.key] = true;
    }
  }
  return { step, last, tasks, done: Object.values(tasks).every(Boolean) };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const READFAIL_WORDS: readonly [string, string][] = [
  [
    "接続",
    `ゲートウェイは、機器の 502 番と TCP の接続を作ってから要求を送ります（1-6）。接続を断られると、要求は出ません。途中のファイアウォールが黙って捨てると、断られずに待たされ、返事をしないときと同じく1回 ${PRODUCT_TIMEOUT_S}秒まで待ちます。`,
  ],
  [
    "例外 02",
    "機器が要求を受け取ったうえで返す「そのアドレスは、この機器では使えない」という返事です（2-5 の例外 03 と同じく、要求の中身がその機器に合わないという返事です）。値は入っていません。",
  ],
  [
    "監査ログ",
    "facility-point-gateway が、1回の読み取り（送り直しを含めて）ごとに1行、audit.jsonl に書く記録です。読めなかった回は ok が false で、error に理由が入ります。",
  ],
  [
    "facility-point-gateway",
    `この道場で例にしているゲートウェイの製品です。gateway.yaml の timeout_s（既定 ${PRODUCT_TIMEOUT_S}秒）まで返事を待ち、読めなければ retries（既定 ${PRODUCT_RETRIES}）の回数まで送り直します。送り直す前に 1秒・2秒…と休み、接続を作り直します。例外 01〜03 は送り直さず、ほかの例外は送り直します。読めなかった回も、value を null・quality を comm_error にした1件を送ります。gateway.yaml の send_comm_error_quality（既定 true）を false にすると送りません。`,
  ],
];

export const READFAIL_DONE =
  "3つの失敗で、ためした回数、あきらめるまでの時間、監査ログの error が違いました。クラウドへ送る1件は、どれも value が null、quality が comm_error でした。";

// ---------------------------------------------------------------- figures

/** The 予想 figure: the premises, not the number of requests. */
export function predictFacts(v: ReadfailVariant): string[] {
  return [
    `読む点: ${METER.short} の${POINT.label}（保持レジスタ ${POINT.address}・${POINT.address + 1}）`,
    v.scene,
    `設定: timeout_s ${PRODUCT_TIMEOUT_S}秒・retries ${PRODUCT_RETRIES}（facility-point-gateway の既定）`,
    "retries: 最初の要求のあとに、送り直す回数の上限",
  ];
}

/** The 確認 figure: the question's premises. */
export const CHECK_FACTS: readonly string[] = [
  "読む点: 電力量計の有効電力（kW）・1分ごと",
  "製品: facility-point-gateway（設定は既定のまま）",
];

export function readfailSheetStage(v: ReadfailVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）: ゲートウェイと電力量計",
      "",
      ...predictFacts(v).map((f) => `- ${f}`),
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）: 電力量計 → ゲートウェイ → クラウド",
    "",
    ...CHECK_FACTS.map((f) => `- ${f}`),
  ].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function readfailSheetTouch(): string {
  const results = STATES.map((s) => readOnce(s));
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...READFAIL_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ゲートウェイ → LAN → ${METER.name}（${target}・ユニットID ${METER.unitId}）。${POINT.label}（保持レジスタ ${POINT.address}・${POINT.address + 1}、float32）を読む。timeout_s ${PRODUCT_TIMEOUT_S}秒・retries ${PRODUCT_RETRIES}（既定）。返事まで 1回 ${REPLY_S}秒（画面の例）。`,
    "",
    `操作: 様子と設定（${STATES.map((s) => s.label).join("・")}）の −／＋ と「1回読む」。読むと結果の表、監査ログの1行、送る1件が出ます。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...results.map(
      (r) =>
        `- ${r.state.label}: ${readRows(r)
          .map(([a, b]) => `${a} ${b}`)
          .join("／")}。監査ログ ${auditLine(r)}。送る1件 ${itemLine(r)}。「${readFeedback(r)}」`,
    ),
    `- 全部終えると: 「${READFAIL_DONE}」`,
  ].join("\n");
}

/** For the tests: the 0x83 the exception reply carries (3-2 explains it). */
export const EXCEPTION_FC_HEX = hexByte(exceptionFunctionCode(readFunctionCode("holding_register")));
