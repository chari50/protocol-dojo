import { forwardedTo, readsIn, type SendMethod, type Subscriber, sendsFor } from "../../../engine";

/**
 * Unit 6-6 「HTTPS か MQTT か」: send AHU-1's 還気温度 (AHU-1.RA-T, 23.5 degC, as 1-8・6-1) once over
 * HTTPS and once over MQTT, and see who gets it. Over HTTPS GW-1 POSTs to an API it names; over
 * MQTT GW-1 publishes to a topic on the MQTT server, which forwards it to the apps that subscribed
 * to that topic (OASIS MQTT 5.0 §1.2). Counts come from src/engine/mqtt.ts. QoS・retain・sessions
 * are 6-7's and are left out. facility-point-gateway sends HTTPS only (MQTT publish is on its
 * ROADMAP for 1.x).
 */

export const TOPIC = "site1/AHU-1/RA-T";
export const OTHER_TOPIC = "site1/AHU-1/SA-T";
export const TOUCH_VALUE = 23.5;

// ---------------------------------------------------------------- 予想

export const DURATION_MIN = 10;
export const INTERVAL_MIN = 2;

export interface MqttVariant {
  id: string;
  holdout?: boolean;
  method: SendMethod;
  apps: number;
}

export const MQTT_VARIANTS: readonly MqttVariant[] = [
  { id: "6-6-a", method: "https", apps: 3 },
  { id: "6-6-b", method: "mqtt", apps: 3 },
  { id: "6-6-h", holdout: true, method: "https", apps: 4 },
];

const other = (m: SendMethod): SendMethod => (m === "https" ? "mqtt" : "https");

export function predictCounts(v: MqttVariant) {
  const reads = readsIn(DURATION_MIN, INTERVAL_MIN);
  const readsWithEnd = readsIn(DURATION_MIN, INTERVAL_MIN, true);
  return {
    reads,
    right: sendsFor(v.method, reads, v.apps),
    /** The other way of sending (as if MQTT were per app, or HTTPS once for all). */
    otherWay: sendsFor(other(v.method), reads, v.apps),
    /** Counting the read at minute 10 too. */
    withEnd: sendsFor(v.method, readsWithEnd, v.apps),
    readTimes: Array.from({ length: reads }, (_, i) => i * INTERVAL_MIN),
  };
}

const APP_NAMES = ["保存アプリ", "画面アプリ", "分析アプリ", "帳票アプリ"];

export function mqttVars(v: MqttVariant): Record<string, string> {
  const n = predictCounts(v);
  const times = n.readTimes.map((t) => `${t}分`).join("・");
  const tail =
    v.method === "https"
      ? `ゲートウェイは、読むたびに ${v.apps}つの API へ1回ずつ POST するので、${n.reads}回 × ${v.apps} で ${n.right}回です。${v.apps}つの API へ送るのは、この問いのための作りです。`
      : `ゲートウェイは、読むたびにトピックへ1回 publish します。何個のアプリが購読していても、配るのは MQTT のサーバーなので、${n.right}回です。`;
  return {
    right: String(n.right),
    w1: String(n.otherWay),
    w2: String(n.withEnd),
    answer: `${n.right}回です。読むのは ${times} の${n.reads}回で、${DURATION_MIN}分ちょうどの回は数えない決まりです。${tail}次の画面で、2つの送り方で1回ずつ送り、だれが受け取るかを見ましょう。`,
  };
}

export function predictLines(v: MqttVariant): string[] {
  const apps = APP_NAMES.slice(0, v.apps).join("・");
  return [
    `GW-1: AHU-1 の還気温度を、0分ちょうどから${INTERVAL_MIN}分ごとに読み、読むたびにすぐ送る`,
    `数え方: ゲートウェイが送った回数。${DURATION_MIN}分ちょうどの回は数えない。送り直しは数えない${v.method === "https" ? "（どの POST にも 200 が返った）" : ""}`,
    v.method === "https"
      ? `送り方: HTTPS。${v.apps}つのアプリ（${apps}）が、それぞれ自分の API で値を受け取る。ゲートウェイは API ごとに POST する`
      : `送り方: MQTT。${v.apps}つのアプリ（${apps}）が、MQTT のサーバーで AHU-1 の還気温度のトピックを購読している`,
  ];
}

// ---------------------------------------------------------------- 触る

export const TASKS = [
  { id: "https", title: "HTTPS で送る" },
  { id: "mqtt", title: "MQTT で送る（画面アプリは購読しない）" },
  { id: "mqtt-sub", title: "画面アプリにもトピックを購読させて、MQTT で送る" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface Sent {
  method: SendMethod;
  sub: boolean;
}

export interface MqttTouch {
  method: SendMethod;
  sub: boolean;
  last: Sent | null;
  done: TaskId[];
  all: boolean;
}

export function mqttTouch(actions: readonly Record<string, unknown>[]): MqttTouch {
  let method: SendMethod = "https";
  let sub = false;
  let last: Sent | null = null;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "method" && (a.method === "https" || a.method === "mqtt")) method = a.method;
    else if (a.action === "sub" && typeof a.on === "boolean") sub = a.on;
    else if (a.action === "send") {
      last = { method, sub };
      const t: TaskId = method === "https" ? "https" : sub ? "mqtt-sub" : "mqtt";
      if (!done.includes(t)) done.push(t);
    }
  }
  return { method, sub, last, done, all: done.length === TASKS.length };
}

export function touchSubscribers(sub: boolean): Subscriber[] {
  return [
    { app: "保存アプリ", topics: [TOPIC] },
    { app: "画面アプリ", topics: sub ? [TOPIC] : [] },
  ];
}

/** Who received the item, by the engine. */
export function receivedBy(s: Sent): string[] {
  return s.method === "https" ? ["保存アプリ"] : forwardedTo(TOPIC, touchSubscribers(s.sub));
}

export const ITEM_JSON = `[{\n "tag_name": "AHU-1.RA-T",\n "value": ${TOUCH_VALUE},\n "unit": "degC"\n}]`;
export const ITEM_CAPTION = "送る1件（どちらの送り方でも同じ JSON。項目は一部）";

/** The lines shown after a send (engine: who received). */
export function sentLines(s: Sent): string[] {
  const got = receivedBy(s);
  if (s.method === "https") {
    const lines = [
      "GW-1 → API（保存アプリの受け口）: 送り先の住所を指定して POST した",
      "API: 1件を保存し、200 を返した",
      `届いたアプリ: ${got.join("・")}`,
    ];
    if (s.sub)
      lines.push(
        "画面アプリの購読は MQTT のサーバーへの申し込みなので、この POST は画面アプリには行きません。HTTPS で画面アプリにも届けるなら、画面アプリの API へもう1回 POST します。",
      );
    return lines;
  }
  return [
    `GW-1 → MQTT のサーバー: トピック ${TOPIC} を付けて publish した（送り先のアプリは指定しない）`,
    "MQTT のサーバー: このトピックを購読しているアプリへ配った",
    `届いたアプリ: ${got.join("・")}${s.sub ? "（ゲートウェイの設定は変えていない）" : ""}`,
    "MQTT のサーバーが受け取ったかは返せます（届け方の段階しだい。6-7 で見ます）。ただし、どのアプリが受け取ったかは、ゲートウェイには返ってきません。",
  ];
}

/** 「ことば」 of 触る. */
export const MQTT_WORDS: readonly [string, string][] = [
  [
    "HTTPS の API",
    "6-1 で見た、クラウドの受け口です。ゲートウェイが送り先の住所を指定して POST し、API が返事を返します。",
  ],
  [
    "MQTT",
    "値を送る決まりの1つです。送る側も受け取る側も、MQTT のサーバーに自分からつなぎに行きます。MQTT も TLS で暗号化して送れます。",
  ],
  [
    "トピック",
    `値に付ける宛名です（ここでは ${TOPIC}）。送る側は、アプリではなくトピックを指定して送ります。`,
  ],
  ["publish", "トピックを付けて、MQTT のサーバーへ値を送ることです。"],
  ["購読", "受け取る側が、MQTT のサーバーに「このトピックの値がほしい」と申し込んでおくことです。"],
];

export const MQTT_PREMISE = `問いとは別の場面です。GW-1 が AHU-1 の還気温度（${TOUCH_VALUE} ℃）を1回送ります。保存アプリも画面アプリも HTTPS の API を持っていますが、ゲートウェイの送り先には保存アプリの API だけを設定しています。保存アプリは MQTT のサーバーでもこのトピックを購読しています。画面アプリは、はじめは何も購読していません。上のボタンで送り方と画面アプリの購読を選び、「1回送る」を押します。`;

export const MQTT_DONE = `${TASKS.length}つをためしました。HTTPS では、ゲートウェイが送り先の API を指定し、その API が返事をしました。MQTT では、ゲートウェイはトピックを付けて1回送りました。MQTT のサーバーが受け取ったかは返せますが、どのアプリが受け取ったかは、ゲートウェイには返ってきません。`;

export const MQTT_PRODUCT =
  "製品の例: facility-point-gateway がネットワークで送るのは、いまは HTTPS の POST だけで、MQTT では送りません。MQTT（と Sparkplug B）で publish する機能は、1.x 以降の予定（ROADMAP）に載っています。HTTPS では、API が 2xx か 409 を返した件を、届いた件として outbox から消すので、API が受け取ったかを1件ずつ確かめられます（この製品は、409 を「同じ件をもう受け取っている」という返事と読みます）。MQTT で送る作りにするなら、受け取ったアプリが保存できたかをどう確かめるかも、設計で決めておきます。たとえば、保存アプリが保存できたことを別の返事で送り返す作りにします。";

// ---------------------------------------------------------------- 確認

export const CHECK_SUBSCRIBERS: readonly Subscriber[] = [
  { app: "保存アプリ", topics: [TOPIC] },
  { app: "画面アプリ", topics: [TOPIC] },
  { app: "分析アプリ", topics: [OTHER_TOPIC] },
];

export const CHECK_LINES: readonly string[] = [
  `GW-1 ─ publish ─ MQTT のサーバー（トピック ${TOPIC}）`,
  ...CHECK_SUBSCRIBERS.map((s) => `${s.app}: 購読 ${s.topics.join("・")}`),
];

// ---------------------------------------------------------------- sheet

export function mqttSheetStage(v: MqttVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function mqttSheetTouch(): string {
  const cases: Sent[] = [
    { method: "https", sub: false },
    { method: "https", sub: true },
    { method: "mqtt", sub: false },
    { method: "mqtt", sub: true },
  ];
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...MQTT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${MQTT_PREMISE}`,
    "",
    `${ITEM_CAPTION}: ${ITEM_JSON.replace(/\n\s*/g, " ")}`,
    "",
    "ボタン: 送り方「HTTPS」「MQTT」、画面アプリ「購読しない」「AHU-1 のトピックを購読」、「1回送る」。送ると、下に送った結果が出ます。",
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "送ったあとに出る文（その組で送るまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map(
      (c) =>
        `- ${c.method === "https" ? "HTTPS" : "MQTT"}・画面アプリ${c.sub ? "は購読" : "は購読しない"}: ${sentLines(c).join(" / ")}`,
    ),
    `- ${TASKS.length}つためすと: 「${MQTT_DONE}」`,
  ].join("\n");
}
