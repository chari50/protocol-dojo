import { type BacnetDevice, directRead, type WhoIsRange, whoIs } from "../../../engine";

/**
 * Unit 3-6 「Who-Is とデバイスインスタンス」: seven BACnet/IP devices on one subnet. The learner turns
 * the device instance range of a Who-Is and sends it, or reads one device at its own IP
 * address. Who the broadcast reaches and who answers come from src/engine/whois.ts (which
 * uses broadcast.ts of 1-5・1-9).
 *
 * AHU-1 is 1-7's BACnet device 1201 at 1-7's address 192.0.2.21 (L-035・L-063); the others
 * are this unit's own. Product facts are from facility-point-gateway: BacnetConfig
 * .device_addresses (read directly), bacnet/client.py _resolve_address (a Who-Is limited to
 * that one device instance, never an open range) and survey / cli.py `discover` (manual,
 * --yes, at most 100 device ids).
 */

export const SUBNET = "192.0.2.0/24";

export interface Device extends BacnetDevice {
  label: string;
}

export const DEVICES: readonly Device[] = [
  { name: "AHU-1", label: "空調機", instance: 1201, ip: "192.0.2.21" },
  { name: "AHU-12", label: "空調機", instance: 1202, ip: "192.0.2.102" },
  { name: "AHU-13", label: "空調機", instance: 1203, ip: "192.0.2.103" },
  { name: "VAV-31", label: "VAV", instance: 3101, ip: "192.0.2.131" },
  { name: "VAV-32", label: "VAV", instance: 3102, ip: "192.0.2.132" },
  { name: "VAV-33", label: "VAV", instance: 3103, ip: "192.0.2.133" },
  { name: "LP-1", label: "照明盤", instance: 4001, ip: "192.0.2.141" },
];

/** The device the touch reads directly. */
export const DIRECT = DEVICES[0] as Device;

const rangeText = (r: WhoIsRange | null) => (r ? `${r.low}〜${r.high}` : "範囲なし");
const n = (k: number) => `${k}台`;

// ---------------------------------------------------------------- 予想

export interface WhoisVariant {
  id: string;
  holdout?: boolean;
  range: WhoIsRange;
}

export const WHOIS_VARIANTS: readonly WhoisVariant[] = [
  { id: "3-6-a", range: { low: 1201, high: 1203 } },
  { id: "3-6-b", range: { low: 3102, high: 3102 } },
  { id: "3-6-h", holdout: true, range: { low: 3101, high: 3103 } },
];

export function whoisVars(v: WhoisVariant): Record<string, string> {
  const r = whoIs(DEVICES, SUBNET, v.range);
  const k = r.replies.length;
  return {
    low: String(v.range.low),
    high: String(v.range.high),
    wrong1: n(k - 1),
    right: n(k),
    wrong2: n(r.reached.length),
    answer: `${n(k)}です。範囲は両端の番号も含むので、${r.replies.join("・")} が返事をします。放送は ${n(r.reached.length)}すべてに着きますが、ほかの ${n(r.reached.length - k)}は返事をしません。`,
  };
}

// ---------------------------------------------------------------- 触る

/** The ranges the knob offers (null: no range). */
export const RANGES: readonly (WhoIsRange | null)[] = [
  null,
  { low: 1201, high: 1299 },
  { low: 1201, high: 1201 },
  { low: 3101, high: 3199 },
  { low: 5000, high: 5099 },
];

export type Last =
  | { kind: "whois"; range: WhoIsRange | null; reached: string[]; replies: string[] }
  | { kind: "direct"; got: string[] };

export type TaskKey = "all" | "one" | "none" | "direct";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  { key: "all", label: "範囲を付けずに Who-Is を送る", doneText: "着いた機器がみな返事をしました。" },
  { key: "one", label: "1台だけが返事をする範囲で送る", doneText: "返事は1台でした。" },
  { key: "none", label: "どの機器も返事をしない範囲で送る", doneText: "返事は来ませんでした。" },
  {
    key: "direct",
    label: `${DIRECT.name} を IP アドレスで直接読む`,
    doneText: `${DIRECT.name} だけが答えました。`,
  },
];

export interface WhoisProgress {
  step: number;
  last: Last | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

/** The 触る state, replayed from sim_actions (read defensively). */
export function whoisProgress(actions: readonly Record<string, unknown>[]): WhoisProgress {
  let step = 0;
  let last: Last | null = null;
  const tasks: Record<TaskKey, boolean> = { all: false, one: false, none: false, direct: false };
  for (const a of actions) {
    if (a.action === "range") {
      if (typeof a.to === "number" && Number.isInteger(a.to) && a.to >= 0 && a.to < RANGES.length)
        step = a.to;
    } else if (a.action === "whois") {
      const range = RANGES[step] ?? null;
      const r = whoIs(DEVICES, SUBNET, range);
      last = { kind: "whois", range, ...r };
      if (range === null && r.replies.length === r.reached.length) tasks.all = true;
      if (r.replies.length === 1) tasks.one = true;
      if (r.replies.length === 0) tasks.none = true;
    } else if (a.action === "direct") {
      last = { kind: "direct", got: directRead(DEVICES, DIRECT.ip) };
      tasks.direct = true;
    }
  }
  return { step, last, tasks, done: Object.values(tasks).every(Boolean) };
}

export const requestText = (last: Last): string =>
  last.kind === "whois"
    ? `${SUBNET} の全員へ（放送）・Who-Is・${rangeText(last.range)}`
    : `${DIRECT.ip}（${DIRECT.name}）へ・還気温度を読む`;

export function whoisFeedback(last: Last): string {
  if (last.kind === "direct")
    return `宛先を ${DIRECT.ip} にした読み取りは放送にならず、ほかの ${n(DEVICES.length - 1)}には着きませんでした。答えたのは ${last.got.join("・")} です。`;
  const reached = n(last.reached.length);
  if (last.range === null)
    return `範囲を付けない Who-Is に、放送が着いた ${reached}がみな返事をしました。送るたびに ${reached}すべてが返事を作って送ります。機器が数百台ある建物では、返事がいっせいに流れ、運用中の機器とネットワークの負担になります。`;
  if (last.replies.length === 0)
    return `範囲 ${rangeText(last.range)} の Who-Is も、放送は ${reached}すべてに着きました。デバイスインスタンスが範囲に入る機器がないので、返事は1つも来ませんでした。`;
  return `範囲 ${rangeText(last.range)} の Who-Is も、放送は ${reached}すべてに着きました。返事をしたのは、デバイスインスタンスが範囲に入る ${n(last.replies.length)}（${last.replies.join("・")}）です。`;
}

/** 「ことば」 of 触る. */
export const WHOIS_WORDS: readonly [string, string][] = [
  [
    "デバイスインスタンス",
    "BACnet で機器を指す番号です（1-7）。この建物では、空調機は 1200 番台、VAV は 3100 番台にしています。名前の数字とデバイスインスタンスの番号は、関係ありません（AHU-1 は 1-7 と同じ機器です）。",
  ],
  [
    "Who-Is の範囲",
    "下限と上限の2つの番号で書きます。下限と同じ番号、上限と同じ番号の機器も範囲に入ります。",
  ],
  [
    "facility-point-gateway",
    "この道場で例にしているゲートウェイの製品です。gateway.yaml の device_addresses に機器の番号と IP アドレスを書いた機器は、その IP アドレスへ直接読みに行きます。書いていない機器には、その機器の番号だけを範囲にした Who-Is（例 1202〜1202）を送り、返ってきた I-Am の送り元を IP アドレスとして覚えます。広い範囲の Who-Is は、人が手で動かす gateway discover（--yes を付け、100台分まで）でだけ送ります。",
  ],
];

export const WHOIS_DONE =
  "範囲を変えても、放送が着く機器の数は変わりませんでした。変わったのは返事をする機器の数です。IP アドレスで直接読むと、放送は出ませんでした。";

/** The device list as text lines (figures and sheet). */
export const deviceLines = (): string[] =>
  DEVICES.map((d) => `${d.label} ${d.name}・デバイスインスタンス ${d.instance}・${d.ip}`);

export const CHECK_FACTS: readonly string[] = [
  `サブネット ${SUBNET} に BACnet の機器7台（運用中）`,
  `${DIRECT.name}: 機器 ${DIRECT.instance}・資料に IP アドレス ${DIRECT.ip}`,
  "VAV-31: 機器 3101・資料に IP アドレスなし",
];

export function whoisSheetStage(_v: WhoisVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      `画面の図（問いの上に出ます）: サブネット ${SUBNET} の BACnet の機器`,
      "",
      ...deviceLines().map((l) => `- ${l}`),
    ].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の建物", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function whoisSheetTouch(): string {
  const runs = RANGES.map((range) => {
    const r = whoIs(DEVICES, SUBNET, range);
    return { kind: "whois", range, ...r } as Last;
  });
  const direct: Last = { kind: "direct", got: directRead(DEVICES, DIRECT.ip) };
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...WHOIS_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図（サブネット ${SUBNET}）:`,
    "",
    ...deviceLines().map((l) => `- ${l}`),
    "",
    `操作: 範囲（${RANGES.map(rangeText).join("・")}）の −／＋、「Who-Is を送る」、「${DIRECT.name} を直接読む」。送ると「要求」の行が出て、着いた機器と返事をした機器に印が付きます。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...runs.map((r) => `- ${requestText(r)}: 「${whoisFeedback(r)}」`),
    `- ${requestText(direct)}: 「${whoisFeedback(direct)}」`,
    `- 全部終えると: 「${WHOIS_DONE}」`,
  ].join("\n");
}
