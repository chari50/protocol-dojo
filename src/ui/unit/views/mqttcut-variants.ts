import {
  CUT_POINTS,
  type CutPoint,
  copiesDelivered,
  type DeliveryLevel,
  readsWhileDown,
  resends,
  valuesDelivered,
} from "../../../engine";

/**
 * Unit 6-7 「切れた回線と MQTT の届け方」: GW-1 publishes AHU-1's 還気温度 (AHU-1.RA-T, as 1-8・6-1・6-6)
 * to the MQTT server of 6-6, at a delivery level 0・1・2, and the line drops right after one publish.
 * Counts come from src/engine/mqttcut.ts. The level's name is the 用語 answer, so no text here
 * says it (L-055・L-166). facility-point-gateway sends HTTPS only (MQTT publish is on its ROADMAP for
 * 1.x), and every value goes through its SQLite outbox first.
 */

export const TOPIC = "site1/AHU-1/RA-T";
export const STATUS_TOPIC = "site1/GW-1/status";
export const TOUCH_VALUE = 23.5;

const hm = (min: number) => {
  const h = 13 + Math.floor(min / 60);
  const m = Math.floor(min % 60);
  const s = Math.round((min % 1) * 60);
  return `${h}:${String(m).padStart(2, "0")}${s ? `:${String(s).padStart(2, "0")}` : ""}`;
};

// ---------------------------------------------------------------- 予想

export const READS = 12;

export interface MqttCutVariant {
  id: string;
  holdout?: boolean;
  level: DeliveryLevel;
  /** Minute (from 13:00) of the publish lost right before the cut. */
  cutAfter: number;
  /** Minute the line is back (between two reads). */
  backAt: number;
}

export const MQTT_CUT_VARIANTS: readonly MqttCutVariant[] = [
  { id: "6-7-a", level: 1, cutAfter: 3, backAt: 7.5 },
  { id: "6-7-b", level: 0, cutAfter: 5, backAt: 7.5 },
  { id: "6-7-h", holdout: true, level: 2, cutAfter: 1, backAt: 6.5 },
];

const otherReading = (l: DeliveryLevel): DeliveryLevel => (l === 0 ? 1 : 0);

export function predictCounts(v: MqttCutVariant) {
  const o = { cutAfter: v.cutAfter, backAt: v.backAt };
  const down = readsWhileDown(READS, o);
  return {
    down,
    right: valuesDelivered(READS, v.level, o),
    /** Read the lost publish the other way (sent again at level 0, or not at levels 1・2). */
    otherWay: valuesDelivered(READS, otherReading(v.level), o),
    /**
     * Off by one at the edge of the outage (review item 8): at levels 1・2, the last read before the
     * line is back (13:07 in 6-7-a) is not counted as lost; at level 0, the lost publish is counted
     * again among the reads while down. Never equal to right or otherWay.
     */
    edge: resends(v.level) ? valuesDelivered(READS, v.level, o) + 1 : valuesDelivered(READS, v.level, o) - 1,
  };
}

export function mqttCutVars(v: MqttCutVariant): Record<string, string> {
  const n = predictCounts(v);
  const first = n.down[0] ?? 0;
  const last = n.down.at(-1) ?? 0;
  const lost = hm(v.cutAfter);
  const tail = resends(v.level)
    ? `${lost} の値は、段階 ${v.level} なので GW-1 が手元に持っていて、つなぎ直したあとに送り直しました。`
    : `${lost} の値は、段階 0 なので GW-1 の手元に残らず、送り直しませんでした。`;
  return {
    right: String(n.right),
    w1: String(n.otherWay),
    w2: String(n.edge),
    answer: `${n.right}個です。読んだのは 13:00〜${hm(READS - 1)} の${READS}個です。${hm(first)}〜${hm(last)} に読んだ${n.down.length}個は、つながっていない間に読んだ値で、この GW-1 は outbox を持たず、メモリにもためないので、送らずに捨てました。${tail}次の画面で、切れる所と段階を変えて確かめましょう。`,
  };
}

/** The rule of the levels as the figure states it (L-165・L-359). */
export const LEVEL_RULE =
  "段階 0 は送りっぱなし。段階 1・2 は、サーバーの受け取りの返事が来るまで値を手元に持ち、来なければ、つなぎ直したあとに送り直す";

/** What GW-1 does with values read while the line is down (the second premise, A-2). */
export const OUTBOX_RULE =
  "GW-1 は outbox を持たず、メモリにもためないので、つながっていない間に読んだ値は送らずに捨てる";

export function predictLines(v: MqttCutVariant): string[] {
  return [
    `GW-1: AHU-1 の還気温度を 13:00 から1分ごと（毎分 00 秒）に${READS}回読み、すぐ publish する（段階 ${v.level}）`,
    `段階の決まり: ${LEVEL_RULE}`,
    `回線: ${hm(v.cutAfter)} の publish の直後に切れ、その値はサーバーに着かなかった。GW-1 は切れたことにすぐ気づいた。${hm(v.backAt)} に、前のつながりの続きとして（返事待ちの値を送り直せる指定で）つなぎ直した`,
    `${OUTBOX_RULE}`,
    "数える物: MQTT のサーバーに届いた値の個数",
  ];
}

// ---------------------------------------------------------------- 触る

export const TASKS = [
  { id: "l0-before", level: 0, cut: "before", title: "段階 0 で、publish が着く前に切る" },
  { id: "l1-after", level: 1, cut: "after", title: "段階 1 で、サーバーに着いたあと（返事が戻る前）に切る" },
  { id: "l2-after", level: 2, cut: "after", title: "段階 2 で、サーバーに着いたあと（返事が戻る前）に切る" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface Tried {
  level: DeliveryLevel;
  cut: CutPoint;
}

export interface MqttCutTouch {
  level: DeliveryLevel;
  cut: CutPoint;
  last: Tried | null;
  done: TaskId[];
  all: boolean;
}

export function mqttCutTouch(actions: readonly Record<string, unknown>[]): MqttCutTouch {
  let level: DeliveryLevel = 0;
  let cut: CutPoint = "before";
  let last: Tried | null = null;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "level" && (a.level === 0 || a.level === 1 || a.level === 2)) level = a.level;
    else if (a.action === "cut" && (a.cut === "before" || a.cut === "after")) cut = a.cut;
    else if (a.action === "run") {
      last = { level, cut };
      const t = TASKS.find((x) => x.level === level && x.cut === cut);
      if (t && !done.includes(t.id)) done.push(t.id);
    }
  }
  return { level, cut, last, done, all: done.length === TASKS.length };
}

export const CUT_LABEL: Readonly<Record<CutPoint, string>> = {
  before: "publish が着く前",
  after: "サーバーに着いたあと（返事が戻る前）",
};

/** The lines shown after a run (engine: how many times the app got the value). */
export function runLines(t: Tried): string[] {
  const n = copiesDelivered(t.level, t.cut);
  const lines = [`GW-1 → MQTT のサーバー: 13:20 の値を publish した（段階 ${t.level}）`];
  if (t.cut === "before") lines.push("回線が切れ、この publish はサーバーに着かなかった");
  else if (t.level === 0)
    lines.push(
      "サーバーは受け取り、保存アプリへ配った。段階 0 では、受け取りの返事を返さない。そのあと回線が切れた",
    );
  else lines.push("サーバーは受け取り、保存アプリへ配ったが、受け取りの返事が GW-1 に戻る前に回線が切れた");
  lines.push(
    `MQTT のサーバー: GW-1 とのつながりが切れたと分かった時点で（気づく前に GW-1 がつなぎ直してきたら、その時点で）、預かっていた遺言「GW-1 offline」を ${STATUS_TOPIC} へ配った`,
    `つなぎ直したあと、GW-1 は ${STATUS_TOPIC} に online を publish し直した（しないと offline のまま残る）`,
  );
  if (!resends(t.level))
    lines.push("つなぎ直したあと: 段階 0 の GW-1 は、送った値を手元に残していないので、送り直さなかった");
  else {
    lines.push("つなぎ直したあと: 受け取りの返事が来ていなかった 13:20 の値を、GW-1 が送り直した");
    if (t.cut === "after")
      lines.push(
        t.level === 1
          ? "サーバーは、送り直された値を新しい1件として受け取り、保存アプリへもう一度配った"
          : "サーバーは、同じ番号の値をもう受け取っていると分かり、保存アプリへは配り直さなかった",
      );
  }
  lines.push(`保存アプリに届いた 13:20 の値: ${n}回`);
  return lines;
}

/** 「ことば」 of 触る. */
export const MQTT_CUT_WORDS: readonly [string, string][] = [
  [
    "届け方の段階（0・1・2）",
    "publish ごとに選ぶ、GW-1 と MQTT のサーバーのあいだの受け渡しの決まりです。数が大きいほど、受け取りの返事のやりとりが増えます。サーバーが購読しているアプリへ配るときは、publish の段階と購読の段階の、低いほうで配ります。",
  ],
  [
    "publish・購読",
    "GW-1 がトピックの名前を付けてサーバーへ送るのが publish、そのトピックを受け取ると申し込んでおくのが購読です。",
  ],
  [
    "前のつながりの続き",
    "つなぎ直すとき、サーバーに前のつながりの状態を続けてもらう指定です（サーバーがつながりの状態を残しておく時間も付けます）。この指定がないと、返事待ちの値は送り直されません。",
  ],
  [
    "遺言",
    "つなぐときに、MQTT のサーバーへ預けておく知らせです。GW-1 が断りなく切れたとき、サーバーが代わりに配ります。",
  ],
  [
    "retain",
    "publish に付ける印です。サーバーはトピックごとに、印の付いた最後の1件を残し、あとから購読したアプリにすぐ渡します。",
  ],
];

export const MQTT_CUT_PREMISE = `問いとは別の場面です。GW-1 が 13:20 に、AHU-1 の還気温度（${TOUCH_VALUE} ℃）を ${TOPIC} へ1回 publish します。保存アプリは、このトピックを段階 2 で購読しています。サーバーと保存アプリの間の回線は切れません。publish のすぐあとに回線が切れ、30秒後に、前のつながりの続きとしてつなぎ直します。GW-1 は、つなぐときに、待たずに配る指定で、retain を付けた遺言を預けています。上のボタンで段階と切れる所を選び、「切って、つなぎ直す」を押します。`;

export const MQTT_CUT_DONE = `${TASKS.length}つをためしました。段階 0 では、着かなかった値は送り直されませんでした。段階 1 では、返事だけが消えると、同じ値が保存アプリに2回届きました。段階 2 では、返事が消えても1回でした。`;

export const MQTT_CUT_PRODUCT =
  "製品の例: facility-point-gateway がネットワークで送るのは、いまは HTTPS の POST だけで、MQTT では送りません（MQTT の publish は、今後の予定に載っています）。送る値はどれも、まず SQLite の outbox（ディスクの上のファイル）に入り、API が 2xx か 409 を返した件を消します（この製品は、409 を「同じ値をもう受け取っている」という返事と読みます）。回線が切れている間に読んだ値も outbox に残り、ゲートウェイを再起動しても消えずに、あとで送ります。保持期限（buffer.retention_hours、既定 72時間）か容量の上限（buffer.max_size_mb、既定 500MB）を超えた分は、古い順に捨てます。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "GW-1 ─ publish（1分ごと）─ MQTT のサーバー ─ 保存アプリ（購読）",
  "画面アプリ: 開いたときに購読し、最新の値を出す",
  "来月の点検: MQTT のサーバーが2時間止まる",
  "この製品には、まだ MQTT で送る機能はない（設計の話）",
];

// ---------------------------------------------------------------- sheet

export function mqttCutSheetStage(v: MqttCutVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function mqttCutSheetTouch(): string {
  const cases: Tried[] = [0, 1, 2].flatMap((level) =>
    (["before", "after"] as const).map((cut) => ({ level: level as DeliveryLevel, cut })),
  );
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...MQTT_CUT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${MQTT_CUT_PREMISE}`,
    "",
    `ボタン: 段階「0」「1」「2」、切れる所${CUT_POINTS.map((c) => `「${CUT_LABEL[c]}」`).join("")}、「切って、つなぎ直す」。押すと、下に起きたことが出ます。`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "押したあとに出る文（その組で押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map((c) => `- 段階 ${c.level}・${CUT_LABEL[c.cut]}: ${runLines(c).join(" / ")}`),
    `- ${TASKS.length}つためすと: 「${MQTT_CUT_DONE}」`,
  ].join("\n");
}
