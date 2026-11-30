import {
  type ConnectResult,
  DIAG_STAGE_LABELS,
  DIAG_STAGES,
  type DiagScenario,
  type DiagStage,
  deviceRow,
  EXCEPTION_NAMES,
  exceptionFunctionCode,
  exceptionHex,
  failingStage,
  hexByte,
  readFunctionCode,
  stageNumber,
} from "../../../engine";

/**
 * Unit 5-5 「値が来ないときの切り分け」: Modbus-TCP electricity meters stop sending values.
 * For each scene the learner reads what facility-point-gateway shows (the device row of
 * `gateway status` / the dashboard, one line of the audit log) and the results of ping and
 * of a connection to port 502, then says which of the four stages the read stops at.
 * The stage always comes from src/engine/diag.ts (failingStage); only the observations are
 * written here.
 *
 * Device names are this unit's own (PM-5〜PM-9, CV-1, PM-21・PM-22): 3-3 uses PM-1 with its
 * own register map, so the names do not overlap (L-035).
 */

export interface DiagScene {
  key: string;
  /** Device as the learner reads it. */
  device: string;
  host: string;
  /** Behind a Modbus-TCP to RS-485 converter: its name, this device's unit ID and a neighbour. */
  behind?: { converter: string; unitId: number; neighbour: string; neighbourUnitId: number };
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

const S = (
  ping: boolean,
  connect: ConnectResult,
  exception: number | null,
  points: number,
  failing: number,
) => ({
  ping,
  connect,
  exception,
  points,
  failing,
});

/**
 * Five scenes for four stages (more cards than answers, L-043); the port stage comes twice,
 * once refused and once timed out, so the same log line leads to two different stages.
 */
export const DIAG_SCENES: readonly DiagScene[] = [
  {
    key: "refused",
    device: "電力量計 PM-6",
    host: "192.0.2.36",
    scenario: S(true, "refused", null, 3, 3),
    point: "電圧",
    table: "input_register",
    note: "ping の返事があるので、IP では行き来できています。502 番への接続を断られたのは、機器の側で Modbus-TCP の受け口が開いていないときの形です。機器の Modbus-TCP の設定（有効か・ポート番号）と、ゲートウェイの設定（gateway.yaml）の port を見比べます。",
    retry: "ping の結果と、502 番への接続の結果を、上から順に見直しましょう。",
  },
  {
    key: "unit",
    device: "電力量計 PM-22",
    host: "192.0.2.50",
    behind: { converter: "変換器 CV-1", unitId: 2, neighbour: "電力量計 PM-21", neighbourUnitId: 1 },
    scenario: S(true, "ok", 0x0b, 2, 2),
    point: "有効電力",
    table: "input_register",
    note: "変換器 CV-1 とは IP で行き来でき、502 番にもつながっています。例外 0B は、変換器がその先のユニットID 2 の機器から返事をもらえなかった、という意味の返事です。同じ線の PM-21 は読めているので、ゲートウェイの設定（gateway.yaml）の unit_id と、PM-22 に設定された番号（局番）を見比べます。",
    retry: "接続はできています。返ってきた例外が、だれのことを言っているかを考えて、もう一度選びましょう。",
  },
  {
    key: "reach",
    device: "電力量計 PM-7",
    host: "192.0.2.37",
    scenario: S(false, "timeout", null, 3, 3),
    point: "電流",
    table: "input_register",
    note: "ping も 502 番への接続も返事がないので、いちばん手前の段から確かめます。機器の電源、LAN の線、機器の IP アドレスの設定、途中の経路を見ます。",
    retry: "1つ目の段から順に、通っているかを見直しましょう。",
  },
  {
    key: "filtered",
    device: "電力量計 PM-8",
    host: "192.0.2.38",
    scenario: S(true, "timeout", null, 3, 3),
    point: "有効電力",
    table: "input_register",
    note: "ping の返事はあるので、IP では行き来できています。502 番への接続だけが時間切れなのは、途中のファイアウォール（通る通信を決める機器）が 502 番を通していないときなどに起きます。ネットワークの管理者に、ゲートウェイから 192.0.2.38 の 502 番が通るかを確かめます。",
    retry: "ping の結果と、502 番への接続の結果を、上から順に見直しましょう。",
  },
  {
    key: "reply",
    device: "電力量計 PM-9",
    host: "192.0.2.39",
    scenario: S(true, "ok", 0x02, 3, 1),
    point: "有効電力",
    table: "input_register",
    okPoints: "電圧・電流",
    note: "PM-9 は答えています（ほかの2点は読めていて、状態は FAILING）。有効電力の要求にだけ、例外 02（その機器で使えないアドレス）が返りました。points.csv の address と register_kind を、機器のレジスタ表と見比べます（3-2・3-3）。",
    retry: "機器が答えているかどうかを、ゲートウェイの状態とログから見直しましょう。",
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
    why: "ping も 502 番も返事がないので、手前の段から確かめます。502 番が時間切れなのも、手前で止まっていれば起きます。",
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
    device: PREDICT_DEVICE.short,
    ping: PING_TEXT(v.scenario.ping),
    port: CONNECT_TEXT[v.scenario.connect],
    right: DIAG_STAGE_LABELS[right],
    wrong1: DIAG_STAGE_LABELS[v.wrong[0]],
    wrong2: DIAG_STAGE_LABELS[v.wrong[1]],
    why: v.why,
  };
};

/** One line of the audit log's error, in the shape facility-point-gateway writes it. */
export function auditError(c: Pick<DiagScene, "device" | "host" | "scenario" | "table">): string {
  const name = c.device.split(" ").at(-1) ?? c.device;
  const target = `${c.host}:${PORT}`;
  const ex = c.scenario.exception;
  if (c.scenario.connect !== "ok")
    return `modbus device '${name}' at ${target}: all read attempts failed (ConnectionError: could not connect to ${target}); next step: …`;
  if (ex === null) return "";
  const fc = hexByte(exceptionFunctionCode(readFunctionCode(c.table)));
  // 01・02・03 fail at once (no retries); other codes are retried first (modbus/client.py).
  if (ex <= 3) return `exception response: function ${fc}, exception code ${exceptionHex(ex)}`;
  return `modbus device '${name}' at ${target}: all read attempts failed (ModbusException: exception response: function ${fc}, exception code ${exceptionHex(ex)}); next step: …`;
}

/** The rows shown for a scene (and the 予想's scene): label and text. */
export function sceneRows(c: DiagScene): [string, string][] {
  const name = c.device.split(" ").at(-1) ?? c.device;
  const s = c.scenario;
  const rows: [string, string][] = [
    ["ゲートウェイの状態", `Device modbus ${name}  ${deviceRow(s.points, s.failing)}`],
    [`監査ログ（${c.point}）`, `"ok": false, "error": "${auditError(c)}"`],
    [`ping ${c.host}`, PING_TEXT(s.ping)],
    [`${PORT} 番への接続`, CONNECT_TEXT[s.connect]],
  ];
  if (c.behind)
    rows.push([
      `同じ${c.behind.converter}の先`,
      `${c.behind.neighbour}（ユニットID ${c.behind.neighbourUnitId}）は読めている。${name} はユニットID ${c.behind.unitId} で読んでいる`,
    ]);
  if (c.okPoints) rows.push([`${name} のほかの点`, `${c.okPoints}は読めている`]);
  return rows;
}

/** The scene's header: device, address, and the converter it sits behind. */
export const sceneTitle = (c: DiagScene, i: number): string =>
  `場面${i + 1} ${c.device}（${c.behind ? `${c.behind.converter} ${c.host}:${PORT} の先` : `${c.host}:${PORT}`}）`;

/** The 予想 and 確認 scenes as a DiagScene-like view (PM-5, all points failing). */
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

export type StagePick = DiagStage;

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
  if (last.right) return `そうです。${stageNumber(last.pick)}つ目の段で止まっています。${last.scene.note}`;
  return last.scene.retry;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const DIAG_WORDS: readonly [string, string][] = [
  [
    "4つの段",
    `${DIAG_STAGES.map((s) => `${stageNumber(s)} ${DIAG_STAGE_LABELS[s]}`).join(" → ")}。手前の段が通らないと、先の段は確かめられません。`,
  ],
  [
    "ゲートウェイの状態",
    "この道場で例にしているゲートウェイの製品（facility-point-gateway）が、gateway status とダッシュボード（見るだけの状態の画面）に出す1行です。機器ごとに、何点のうち何点の読み取りが失敗しているかを出し、全点なら DOWN、一部なら FAILING と書きます。",
  ],
  [
    "監査ログ",
    "同じ製品が、読みに行った1回ごとに書く記録（audit.jsonl）です。読めなかった回は ok が false で、error に理由が入ります（画面では長い文を … で縮めています）。",
  ],
  [
    "ping・接続の結果",
    "ゲートウェイの機械から確かめた結果です（ping 192.0.2.36 や nc -vz 192.0.2.36 502 などのコマンド）。どちらも、機器の値を読み書きしません。",
  ],
  [
    "変換器",
    "Modbus-TCP と、RS-485 の線（シリアル）をつなぐ箱です。線の先の機器を、ユニットIDで区別します。例外の名前にある GATEWAY は、この変換器のことです。",
  ],
  ["例外", "機器や変換器が、要求に答えられないときに返す返事です。理由を番号（02・0B など）で知らせます。"],
];

/** Shown when every scene is done (the 用語's word appears here first, L-013). */
export const DIAG_DONE =
  "5つの場面とも、手前の段から順に確かめると、止まっている段が1つに決まりました。この進め方を、現場では切り分けと呼びます。どの段で止まっても、クラウドに届く quality は comm_error（5-1）なので、段はログと確かめた結果から決めます。";

const exceptionLine = (c: DiagScene) =>
  c.scenario.exception === null
    ? ""
    : `（例外 ${exceptionHex(c.scenario.exception)} は Modbus の規格の名前で ${EXCEPTION_NAMES[c.scenario.exception]}）`;

/** The rows of a scene as text (for the sheet and the scene's accessible text). */
export const sceneText = (c: DiagScene, i: number): string =>
  [`${sceneTitle(c, i)}`, ...sceneRows(c).map(([k, t]) => `  - ${k}: ${t}`)].join("\n");

/** The 触る screen as text for `npm run sheet`. */
export function diagSheetTouch(v: DiagVariant): string {
  const picks = DIAG_STAGES.map((s) => DIAG_STAGE_LABELS[s]).join("／");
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
    `ためすこと: 場面のカードが1枚ずつ出ます（${DIAG_SCENES.length}枚。選ぶ段は ${DIAG_STAGES.length}つなので、同じ段になる場面もあります）。それぞれ「どの段で止まっている？」に ${picks} から選びます。`,
    "",
    ...DIAG_SCENES.flatMap((c, i) => [sceneText(c, i), ""]),
    "選んだあとに出る文（その場面で選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...DIAG_SCENES.map(
      (c, i) =>
        `- 場面${i + 1}: 違う段を選ぶと「${c.retry}」、合う段を選ぶと「そうです。${stageNumber(sceneStage(c))}つ目の段で止まっています。${c.note}」${exceptionLine(c)}`,
    ),
    `- 全部終えると: 「${DIAG_DONE}」`,
  ].join("\n");
}
