import {
  type ConnectResult,
  DIAG_STAGE_LABELS,
  DIAG_STAGES,
  type DiagScenario,
  type DiagStage,
  deviceRow,
  exceptionFunctionCode,
  failingStage,
  readDocAddress,
  readFunctionCode,
  stageNumber,
} from "../../../engine";
import { TABLE_NAME } from "./mbtable-variants";

/**
 * Unit 5-5 「値が来ないときの切り分け」: Modbus-TCP electricity meters stop sending values.
 * For each scene the learner reads what facility-point-gateway shows (the device row of
 * `gateway status` / the dashboard, one line of the audit log) and the results of ping and
 * of a connection to port 502, then says which of the four stages to check from.
 * The stage always comes from src/engine/diag.ts (failingStage); only the observations are
 * written here.
 *
 * Device names are this unit's own (PM-5〜PM-10, CV-1, PM-21〜PM-23): 3-3 uses PM-1 with its
 * own register map, so the names do not overlap (L-035).
 *
 * The audit lines follow facility-point-gateway's code paths and pymodbus 3.13.0 (the
 * gateway pins pymodbus>=3.9,<4), checked in the wheel's source:
 * - no connection: modbus/client.py raises ConnectionError("could not connect to host:port"),
 *   and _client_retry.format_comm_error wraps the last attempt's error;
 * - exception 01・02・03: client.py fails at once with str(ExceptionResponse), no wrapper —
 *   pymodbus prints "ExceptionResponse(dev_id=…, function_code=<decimal>, exception_code=…)";
 * - other exceptions (0B): retried as ModbusException, whose str adds "Modbus Error: ";
 * - no reply after connecting: the attempt's time budget runs out ("timeout after 5.0s").
 * The "next step" part of format_comm_error is shortened to "…" (省略形, L-010).
 */

export interface DiagScene {
  key: string;
  /** Device as the learner reads it. */
  device: string;
  host: string;
  /** The unit_id the gateway sends (gateway.yaml; 1 is the product's default). */
  unitId: number;
  /** Behind a Modbus-TCP to RS-485 converter: its name, and a device on the same line that reads. */
  behind?: { converter: string; neighbour: string };
  scenario: DiagScenario;
  /** The point whose read is shown in the log, and its table (for the exception's function code). */
  point: string;
  table: "input_register" | "holding_register";
  /** Other points of the same device that still read (shown only when some do). */
  okPoints?: string;
  /** Said once picked right. */
  note: string;
  /** Said after a wrong pick: where to look again (no answer in it). */
  retry: string;
}

export const PORT = 502;
/** gateway.yaml's timeout_s default (config/models.py ModbusDeviceConfig). */
export const TIMEOUT_S = 5.0;

const S = (
  ping: boolean,
  connect: ConnectResult,
  exception: number | null,
  points: number,
  failing: number,
  silent = false,
): DiagScenario => ({ ping, connect, exception, points, failing, ...(silent ? { silent } : {}) });

/** 30001-style document number for the 確認 of the PM-9 note, worked out by the engine (3-3). */
const DOC_EXAMPLE = readDocAddress("30001", "5digit");

const RETRY_CONNECT = "ping の結果と、502 番への接続の結果を、上から順に見直しましょう。";
const RETRY_ANSWERED = "機器が答えているかどうかを、ゲートウェイの状態とログから見直しましょう。";

/**
 * Seven scenes for four stages (more cards than answers, L-043). Every stage comes at least
 * twice except stage 1, and the 返事の中身 stage is neither last nor only after the others
 * (judge 5-5 E). Three scenes write the same 「could not connect」 line (judge 5-5 L).
 */
export const DIAG_SCENES: readonly DiagScene[] = [
  {
    key: "refused",
    device: "電力量計 PM-6",
    host: "192.0.2.36",
    unitId: 1,
    scenario: S(true, "refused", null, 3, 3),
    point: "電圧",
    table: "input_register",
    note: "ping の返事があるので、IP では行き来できています。502 番への接続を断られたのは、機器の Modbus-TCP の受け口が開いていない、同時につなげる数の上限に達している（ほかの監視の装置や試験の道具がつないだまま）、途中のファイアウォールが拒んでいる、などのときの形です。ping と 502 番の結果から、止まっている所をポートの段まで切り分けられました。",
    retry: RETRY_CONNECT,
  },
  {
    key: "function",
    device: "電力量計 PM-10",
    host: "192.0.2.42",
    unitId: 1,
    scenario: S(true, "ok", 0x01, 3, 1),
    point: "積算電力量",
    table: "input_register",
    okPoints: "電圧・電流（どちらも保持レジスタ）",
    note: "PM-10 は答えています（ほかの2点は読めていて、状態は FAILING）。積算電力量の要求にだけ、例外 01（その機器で使えない機能コード）が返りました。入力レジスタを読む機能 04 に対応していない機器です。レジスタ表で、その点が入力レジスタか保持レジスタかを確かめ、points.csv の register_kind を見直します（3-2）。",
    retry: RETRY_ANSWERED,
  },
  {
    key: "unit",
    device: "電力量計 PM-22",
    host: "192.0.2.50",
    unitId: 2,
    behind: { converter: "変換器 CV-1", neighbour: "電力量計 PM-21" },
    scenario: S(true, "ok", 0x0b, 2, 2),
    point: "有効電力",
    table: "input_register",
    note: "例外 0B は、変換器 CV-1 がその先のユニットID 2 の機器から返事をもらえなかった、という返事です。同じ線の PM-21 は読めているので、変換器と線の元のほうは動いています。PM-22 の電源、PM-22 までの RS-485 の分かれた線、PM-22 の通信の設定（速度・パリティ）、gateway.yaml の unit_id と PM-22 に設定された局番（ユニットIDのこと）を見比べます。",
    retry: "接続はできています。返ってきた例外が、だれのことを言っているかを考えて、もう一度選びましょう。",
  },
  {
    key: "reach",
    device: "電力量計 PM-7",
    host: "192.0.2.37",
    unitId: 1,
    scenario: S(false, "timeout", null, 3, 3),
    point: "電流",
    table: "input_register",
    note: "ping も 502 番への接続も返事がありません。IP で行き来できていると示す結果が1つもないので、1つ目の段から確かめます。機器の電源、LAN の線、IP アドレスの設定、途中の経路を見ます。同じネットワークなら、arp -a で相手の MAC アドレス（LAN の機械ごとの番号）が見えるかも確かめます。",
    retry: "1つ目の段から順に、通っているかを見直しましょう。",
  },
  {
    key: "reply",
    device: "電力量計 PM-9",
    host: "192.0.2.39",
    unitId: 1,
    scenario: S(true, "ok", 0x02, 3, 1),
    point: "有効電力",
    table: "input_register",
    okPoints: "電圧・電流",
    note: `PM-9 は答えています（ほかの2点は読めていて、状態は FAILING）。有効電力の要求にだけ、例外 02（その機器で使えないアドレス）が返りました。points.csv の address と register_kind を、機器のレジスタ表と見比べます。表の番号が ${DOC_EXAMPLE.written} の形なら、頭の表の数字を外した番号（${DOC_EXAMPLE.written} → ${TABLE_NAME[DOC_EXAMPLE.table]} ${DOC_EXAMPLE.number}番）から1を引いて、アドレス ${DOC_EXAMPLE.address} と書いたかを確かめます（3-3）。32ビットの値なら、読む数も確かめます。`,
    retry: RETRY_ANSWERED,
  },
  {
    key: "silent",
    device: "電力量計 PM-23",
    host: "192.0.2.50",
    unitId: 3,
    behind: { converter: "変換器 CV-1", neighbour: "電力量計 PM-21" },
    scenario: S(true, "ok", null, 2, 2, true),
    point: "有効電力",
    table: "input_register",
    note: "502 番にはつながり、要求も送れています。返事がないまま時間切れになりました。変換器によっては、例外 0B を返さずに黙るものもあります。同じ線の PM-21 は読めているので、PM-23 の電源・線・通信の設定と、gateway.yaml の unit_id と局番を確かめます。",
    retry: "接続はできています。要求を送ったあと、だれが答えなかったかを考えて、もう一度選びましょう。",
  },
  {
    key: "filtered",
    device: "電力量計 PM-8",
    host: "192.0.2.38",
    unitId: 1,
    scenario: S(true, "timeout", null, 3, 3),
    point: "有効電力",
    table: "input_register",
    note: "ping の返事はあるので、IP では行き来できています。502 番への接続だけが時間切れなのは、途中のファイアウォール（通る通信を決める機器）が 502 番を通していないときなどに起きます。ネットワークの管理者に、ゲートウェイから 192.0.2.38 の 502 番が通るかを確かめます。",
    retry: RETRY_CONNECT,
  },
];

export const sceneStage = (c: DiagScene): DiagStage => {
  const s = failingStage(c.scenario);
  if (!s) throw new Error(`scene ${c.key} has no failing stage`);
  return s;
};

/** The 予想's scene: PM-5 at 192.0.2.35, what ping and port 502 showed. */
export interface DiagVariant {
  id: string;
  holdout?: boolean;
  scenario: DiagScenario;
  /** The two other options shown around the right one. */
  wrong: [DiagStage, DiagStage];
  /** One sentence after the answer: why that stage. */
  why: string;
}

export const PREDICT_DEVICE = {
  device: "電力量計 PM-5",
  short: "PM-5",
  host: "192.0.2.35",
  points: 3,
} as const;

export const DIAG_VARIANTS: readonly DiagVariant[] = [
  {
    id: "5-5-a",
    scenario: S(true, "refused", null, 3, 3),
    wrong: ["reach", "unit"],
    why: "ping の返事があるので、IP では行き来できています。そのうえで 502 番への接続を断られています。",
  },
  {
    id: "5-5-b",
    scenario: S(false, "timeout", null, 3, 3),
    wrong: ["port", "unit"],
    why: "ping も 502 番も返事がないので、IP で行き来できていると示す結果がありません。手前の段から確かめます。",
  },
  {
    id: "5-5-h",
    holdout: true,
    scenario: S(true, "timeout", null, 3, 3),
    wrong: ["reach", "reply"],
    why: "ping の返事があるので、IP では行き来できています。502 番への接続だけが時間切れです。",
  },
];

export const PING_TEXT = (ping: boolean) => (ping ? "返事あり" : "返事なし");
export const CONNECT_TEXT: Record<ConnectResult, string> = {
  ok: "つながった",
  refused: "断られた",
  timeout: "時間切れ",
};

export const diagVars = (v: DiagVariant): Record<string, string> => {
  const right = failingStage(v.scenario);
  if (!right) throw new Error(`variant ${v.id} has no failing stage`);
  return {
    ping: PING_TEXT(v.scenario.ping),
    port: CONNECT_TEXT[v.scenario.connect],
    right: DIAG_STAGE_LABELS[right],
    wrong1: DIAG_STAGE_LABELS[v.wrong[0]],
    wrong2: DIAG_STAGE_LABELS[v.wrong[1]],
    why: v.why,
  };
};

const shortName = (device: string) => device.split(" ").at(-1) ?? device;

/** The audit log's error for the scene, as facility-point-gateway writes it (see the top). */
export function auditError(c: Pick<DiagScene, "device" | "host" | "scenario" | "table" | "unitId">): string {
  const target = `${c.host}:${PORT}`;
  const wrap = (detail: string) =>
    `modbus device '${shortName(c.device)}' at ${target}: all read attempts failed (${detail}); next step: …`;
  const s = c.scenario;
  if (s.connect !== "ok") return wrap(`ConnectionError: could not connect to ${target}`);
  if (s.silent) return wrap(`timeout after ${TIMEOUT_S.toFixed(1)}s`);
  if (s.exception === null) return "";
  const pdu = `ExceptionResponse(dev_id=${c.unitId}, function_code=${exceptionFunctionCode(readFunctionCode(c.table))}, exception_code=${s.exception})`;
  // 01・02・03 fail at once with the bare text; other codes are retried first (modbus/client.py).
  if (s.exception <= 3) return pdu;
  return wrap(`ModbusException: Modbus Error: ${pdu}`);
}

/** The rows shown for a scene: label and text. */
export function sceneRows(c: DiagScene): [string, string][] {
  const name = shortName(c.device);
  const s = c.scenario;
  const rows: [string, string][] = [
    ["ゲートウェイの状態", `Device modbus ${name}  ${deviceRow(s.points, s.failing)}`],
    [`監査ログ（${c.point}）`, `"ok": false, "error": "${auditError(c)}"`],
    [`ping ${c.host}`, PING_TEXT(s.ping)],
    [`${PORT} 番への接続`, CONNECT_TEXT[s.connect]],
  ];
  if (c.behind) rows.push([`同じ線の機器`, `${c.behind.neighbour} は読めている`]);
  if (c.okPoints) rows.push([`${name} のほかの点`, `${c.okPoints}は読めている`]);
  return rows;
}

/** The scene's header: device, address, and the converter it sits behind. */
export const sceneTitle = (c: DiagScene, i: number): string =>
  `場面${i + 1} ${c.device}（${c.behind ? `${c.behind.converter} ${c.host}:${PORT} の先` : `${c.host}:${PORT}`}）`;

/** The 予想's figure: PM-5, all points failing, ping and port results. */
export const predictRows = (v: DiagVariant): [string, string][] => [
  [
    "ゲートウェイの状態",
    `Device modbus ${PREDICT_DEVICE.short}  ${deviceRow(v.scenario.points, v.scenario.failing)}`,
  ],
  [`ping ${PREDICT_DEVICE.host}`, PING_TEXT(v.scenario.ping)],
  [`${PORT} 番への接続`, CONNECT_TEXT[v.scenario.connect]],
];

export const CHECK_ROWS: [string, string][] = [
  ["ゲートウェイの状態", `Device modbus ${PREDICT_DEVICE.short}  ${deviceRow(3, 3)}`],
  ["クラウドに届く quality", "comm_error（value は null）"],
];

export interface DiagProgress {
  sorted: string[];
  current: DiagScene | null;
  last: { scene: DiagScene; pick: DiagStage; right: boolean } | null;
  done: boolean;
}

const isStage = (x: unknown): x is DiagStage => (DIAG_STAGES as readonly unknown[]).includes(x);

/** Scenes answered, in order, from `stage` actions (read defensively). */
export function diagProgress(actions: readonly Record<string, unknown>[]): DiagProgress {
  const sorted: string[] = [];
  let last: DiagProgress["last"] = null;
  const cur = () => DIAG_SCENES.find((c) => !sorted.includes(c.key)) ?? null;
  for (const a of actions) {
    if (a.action !== "stage" || !isStage(a.pick)) continue;
    const c = cur();
    if (!c || a.scene !== c.key) continue;
    const right = a.pick === sceneStage(c);
    if (right) sorted.push(c.key);
    last = { scene: c, pick: a.pick, right };
  }
  const current = cur();
  return { sorted, current, last, done: current === null };
}

export function stageFeedback(last: NonNullable<DiagProgress["last"]>): string {
  if (last.right) return `そうです。${stageNumber(last.pick)}つ目の段から確かめます。${last.scene.note}`;
  return last.scene.retry;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const DIAG_WORDS: readonly [string, string][] = [
  [
    "4つの段",
    `${DIAG_STAGES.map((s) => `${stageNumber(s)} ${DIAG_STAGE_LABELS[s]}`).join(" → ")}。段は1から順に確かめ、最初に通らなかった段を探します。ping に答えない設定の機器もあるので、ping の返事がなくても 502 番につながれば、段1は通っています。`,
  ],
  [
    "ゲートウェイの状態",
    "この道場で例にしているゲートウェイの製品（facility-point-gateway）が、gateway status とダッシュボード（見るだけの状態の画面）に出す1行です。機器ごとに、何点のうち何点の読み取りが失敗しているかを出し、全点なら DOWN、一部なら FAILING と書きます。",
  ],
  [
    "監査ログ",
    "同じ製品が、読みに行った1回ごとに書く記録（audit.jsonl）です。読めなかった回は ok が false で、error に理由が入ります。送り直しても読めなかったときは「all read attempts failed（…）」の形で、最後の理由をかっこに入れます（後ろの next step の文は … で縮めています）。例外 01〜03 のように送り直しても変わらない失敗は、前置きのない短い1行になります。",
  ],
  [
    "ping・接続の結果",
    `ゲートウェイを動かしているパソコン（サーバー）から確かめた結果です。ping <機器の IP> で IP の行き来を、nc -vz <機器の IP> ${PORT} で ${PORT} 番につながるかだけを試します。どちらも、機器の値を読み書きしません。`,
  ],
  [
    "変換器",
    "Modbus-TCP と、RS-485 の線（シリアル）をつなぐ箱です。線の先の機器を、ユニットIDで区別します。",
  ],
  [
    "例外",
    "機器や変換器が、要求に答えられないときに返す返事です。理由を番号で知らせます。0A・0B は変換器が「線の先の機器に届かない・返事がない」と知らせる番号で、3つ目の段の話です。01・02 などそれ以外は、機器が答えたうえで断った返事で、4つ目の段の話です。",
  ],
  [
    "ログの数",
    "ログの数は10進数です。function_code=132 は16進数で 0x84 で、入力レジスタを読む機能 04 に、例外の印の 0x80 を足した数です（3-2）。どの機能で断られたかが分かります。exception_code=11 は16進数の 0B です。",
  ],
];

/** Shown when every scene is done (the 用語's word is shown earlier, after scene 1, L-013). */
export const DIAG_DONE =
  "7つの場面とも、手前の段から順に確かめると、止まっている段が1つに決まりました。どの段で止まっても、読めなかった点がクラウドに届くときの quality は comm_error（5-1）です。";

/** The rows of a scene as text (for the sheet). */
export const sceneText = (c: DiagScene, i: number): string =>
  [`${sceneTitle(c, i)}`, ...sceneRows(c).map(([k, t]) => `  - ${k}: ${t}`)].join("\n");

/** The 触る screen as text for `npm run sheet`. */
export function diagSheetTouch(v: DiagVariant): string {
  const picks = DIAG_STAGES.map((s) => `${stageNumber(s)}. ${DIAG_STAGE_LABELS[s]}`).join("／");
  return [
    "画面の絵（ステップの上に出るもの）:",
    "",
    `- 問いの画面: ${PREDICT_DEVICE.device}（Modbus-TCP、${PREDICT_DEVICE.host}:${PORT}）。${predictRows(v)
      .map(([k, t]) => `${k}: ${t}`)
      .join("、")}`,
    `- 確認の画面: ${PREDICT_DEVICE.device}（Modbus-TCP、${PREDICT_DEVICE.host}:${PORT}）。${CHECK_ROWS.map(([k, t]) => `${k}: ${t}`).join("、")}`,
    "",
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...DIAG_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `ためすこと: 場面のカードが1枚ずつ出ます（${DIAG_SCENES.length}枚。選ぶ段は ${DIAG_STAGES.length}つなので、同じ段になる場面もあります）。それぞれ「どの段で止まっていそう？」に ${picks} から選びます。`,
    "",
    ...DIAG_SCENES.flatMap((c, i) => [sceneText(c, i), ""]),
    "選んだあとに出る文（その場面で選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...DIAG_SCENES.map(
      (c, i) =>
        `- 場面${i + 1}: 違う段を選ぶと「${c.retry}」、合う段を選ぶと「そうです。${stageNumber(sceneStage(c))}つ目の段から確かめます。${c.note}」`,
    ),
    `- 全部終えると: 「${DIAG_DONE}」`,
  ].join("\n");
}
