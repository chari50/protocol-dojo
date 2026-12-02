import {
  BIP_FROM,
  BIP_SUBNETS,
  type BipSubnet,
  broadcastReach,
  devicesReached,
  unicastTarget,
} from "../../../engine";
import { DEVICES as WHOIS_DEVICES } from "./whois-variants";

/**
 * Unit 3-9 「サブネットの向こうの BACnet 機器」: three IP subnets joined by an IP router.
 * Subnet A is 3-6's 192.0.2.0/24 with its seven devices (same names, device instances and IP
 * addresses) and the gateway (not named: GW-1 is first named in 6-2, L-091); B and C are this unit's. Relays (the term, never
 * named before the 用語 step: 「中継の機器」 here) carry a broadcast between the subnets that have
 * one. Who is reached comes from src/engine/bbmd.ts.
 */

export const GW = "ゲートウェイ";
const n = (k: number) => `${k}台`;
const subnet = (id: string): BipSubnet => {
  const s = BIP_SUBNETS.find((x) => x.id === id);
  if (!s) throw new Error(`bipnet: no subnet ${id}`);
  return s;
};
export const SUB_A = subnet("A");
export const SUB_B = subnet("B");
export const SUB_C = subnet("C");
export const SUB_IDS: readonly string[] = BIP_SUBNETS.map((s) => s.id);
export const ALL_DEVICES = BIP_SUBNETS.reduce((k, s) => k + s.devices.length, 0);

/** LP-1 carries 3-6's label (照明盤); AHU and VAV are known from earlier units. */
const LABELED: readonly string[] = ["LP-1"];
export const devName = (name: string) => {
  const d = LABELED.includes(name) ? WHOIS_DEVICES.find((x) => x.name === name) : undefined;
  return d ? `${name}（${d.label}）` : name;
};
const names = (s: BipSubnet) => s.devices.map((d) => devName(d.name)).join("・");
const listIds = (ids: readonly string[]) => ids.join("・");

// ---------------------------------------------------------------- 予想

export interface BipVariant {
  id: string;
  holdout?: boolean;
  /** Subnets with a relay (all relays list each other). */
  relays: readonly string[];
}

export const BIP_VARIANTS: readonly BipVariant[] = [
  { id: "3-9-a", relays: ["A", "B"] },
  { id: "3-9-b", relays: ["A", "C"] },
  { id: "3-9-h", holdout: true, relays: ["B", "C"] },
];

export const reachedCount = (relays: readonly string[]) =>
  devicesReached(BIP_SUBNETS, relays, BIP_FROM).length;

/** The 予想's options: the answer, A alone (or one more when that is the answer), every device. */
export function bipCounts(v: BipVariant): { right: number; near: number; all: number } {
  const right = reachedCount(v.relays);
  const local = SUB_A.devices.length;
  return { right, near: right === local ? local + 1 : local, all: ALL_DEVICES };
}

export function bipVars(v: BipVariant): Record<string, string> {
  const { right, near, all } = bipCounts(v);
  const got = broadcastReach(BIP_SUBNETS, v.relays, BIP_FROM);
  const others = BIP_SUBNETS.filter((s) => s.id !== BIP_FROM);
  const carried = others.filter((s) => got.includes(s.id));
  const missed = others.filter((s) => !got.includes(s.id));
  const head = `${n(right)}です。${GW}の放送は、まずサブネット A の${n(SUB_A.devices.length)}に着きます。IP ルーターは放送を通しません。`;
  const body = v.relays.includes(BIP_FROM)
    ? `A の中継の機器がそれを受けて、${carried.map((s) => `${s.id} の中継の機器`).join("・")}へ送り、受けた中継の機器が自分のサブネットに放送し直すので、${carried.map((s) => `${names(s)}`).join("・")}にも着きます。${missed.map((s) => s.id).join("・")} には中継の機器がないので、${missed.map(names).join("・")}には着きません。`
    : `A には中継の機器がないので、${GW}の放送を受けて運ぶ機器がありません。${listIds(v.relays)} の中継の機器は、A の放送を受け取らないので、${others.map(names).join("・")}には着きません。`;
  return {
    right: n(right),
    w1: n(near),
    w2: n(all),
    answer: `${head}${body}${GW}と中継の機器は数えません。I-Am を放送で返す機器なら、同じ中継の機器を通って戻ります（送り元へ直接返す機器もあります）。次の画面で、中継の機器を置く場所を変えて送ってみましょう。`,
  };
}

// ---------------------------------------------------------------- 触る

export const DIRECT = SUB_B.devices[0] as BipSubnet["devices"][number];

export const TASKS = ["none", "aonly", "ab", "direct"] as const;
export type Task = (typeof TASKS)[number];

export interface Last {
  kind: "whois" | "direct";
  /** Subnets with a relay when it was sent. */
  relays: string[];
  /** Devices it reached. */
  got: string[];
}

export interface BipSim {
  relays: string[];
  last: Last | null;
  done: Task[];
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

function reached(k: Task, last: Last): boolean {
  if (k === "direct") return last.kind === "direct" && last.relays.length === 0;
  if (last.kind !== "whois") return false;
  if (k === "none") return last.relays.length === 0;
  if (k === "aonly") return same(last.relays, ["A"]);
  return same(last.relays, ["A", "B"]);
}

/** The scene from `relay`, `whois` and `direct` actions (read defensively). */
export function bipSim(actions: readonly Record<string, unknown>[]): BipSim {
  let relays: string[] = [];
  let last: Last | null = null;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "relay" && typeof a.subnet === "string" && SUB_IDS.includes(a.subnet)) {
      const id = a.subnet;
      relays = relays.includes(id)
        ? relays.filter((x) => x !== id)
        : SUB_IDS.filter((x) => x === id || relays.includes(x));
      continue;
    }
    if (a.action === "whois")
      last = { kind: "whois", relays, got: devicesReached(BIP_SUBNETS, relays, BIP_FROM).map((d) => d.name) };
    else if (a.action === "direct") {
      const d = unicastTarget(BIP_SUBNETS, DIRECT.ip);
      last = { kind: "direct", relays, got: d ? [d.name] : [] };
    } else continue;
    for (const t of TASKS) if (!done.includes(t) && reached(t, last)) done.push(t);
  }
  return { relays, last, done };
}

export function taskText(k: Task): { title: string; done: string } {
  if (k === "none")
    return {
      title: "中継の機器を1台も置かずに、Who-Is を送る",
      done: `Who-Is は A の${n(reachedCount([]))}にだけ着きました。IP ルーターは、放送を B・C へ通しません。`,
    };
  if (k === "aonly")
    return {
      title: "A にだけ中継の機器を置いて、Who-Is を送る",
      done: `着いたのは、やはり A の${n(reachedCount(["A"]))}でした。A の中継の機器には、放送を渡す相手の中継の機器がありません。`,
    };
  if (k === "ab")
    return {
      title: "A と B に中継の機器を置いて（C には置かずに）、Who-Is を送る",
      done: `B の ${names(SUB_B)}にも着き、着いた機器は${n(reachedCount(["A", "B"]))}になりました。`,
    };
  return {
    title: `中継の機器を置かずに、${DIRECT.name} を IP アドレスで直接読む`,
    done: `宛先を ${DIRECT.ip} に決めた読み取りは、IP ルーターを越えて ${DIRECT.name} に着きました。放送ではないので、ほかの機器には着きません。`,
  };
}

export const BIP_DONE =
  "4つをためしました。Who-Is の放送と、宛先を1台に決めた読み取りとで、着く機器の範囲を見比べました。";

/** 「ことば」 of 触る: [word, what it is]. */
export const BIP_WORDS: readonly [string, string][] = [
  [
    "IP ルーター",
    "サブネットとサブネットをつなぐ機器です。宛先を1台に決めた送り方（IP アドレスを決めた読み取りや ping）は通しますが、放送は通しません。",
  ],
  [
    "中継の機器",
    "BACnet の放送を、サブネットの外へ運ぶ機器です。自分のサブネットの放送を受けると、登録してある相手の中継の機器へ1台ずつ宛てて送ります。受けた中継の機器は、自分のサブネットに放送し直します。",
  ],
  [
    "Foreign Device 登録",
    "中継の機器のないサブネットの機器が、ほかのサブネットの中継の機器に自分を登録して、放送を運んでもらう方法です。中継の機器のないサブネットにいるゲートウェイも、この登録をすれば放送を運んでもらえます。登録には期限があり、続けるには登録し直します。この画面では ためしません。",
  ],
];

export const PREMISE = `問いと同じ建物です。${GW}はサブネット A にいます。置いた中継の機器は、互いを登録します。最初は、どのサブネットにも中継の機器がありません。`;

// ---------------------------------------------------------------- 確認

/** The 確認's relays: unlike every 予想 version and every 触る task (L-117). */
export const CHECK_RELAYS: readonly string[] = ["B"];
/** The relay layouts the 触る tasks send with. */
export const TASK_RELAYS: readonly (readonly string[])[] = [[], ["A"], ["A", "B"]];

export const CHECK_FACTS: readonly string[] = [
  `${GW}: 192.0.2.0/24 にいる`,
  "AHU-61（機器 6101）: 198.51.100.61（198.51.100.0/24）",
  "VAV-71（機器 7101）: 203.0.113.71（203.0.113.0/24）",
  `中継の機器: ${BIP_SUBNETS.filter((x) => CHECK_RELAYS.includes(x.id))
    .map((x) => x.cidr)
    .join("・")} にだけある。${BIP_SUBNETS.filter((x) => !CHECK_RELAYS.includes(x.id))
    .map((x) => x.cidr)
    .join(" と ")} にはない`,
  "IP ルーター: 宛先を1台に決めた通信を通す。BACnet の通信（UDP 47808）も止めていない",
  "ゲートウェイから 198.51.100.61 へ ping は通る",
  "gateway.yaml の device_addresses: どちらもまだ書いていない",
  "この製品の探し方: device_addresses にない機器は、番号だけを範囲にした Who-Is を、宛先を決めずに放送する",
];

// ---------------------------------------------------------------- sheet

export const subnetLine = (s: BipSubnet, relays: readonly string[]) =>
  `サブネット ${s.id}（${s.cidr}）: ${s.id === BIP_FROM ? `${GW}・` : ""}${names(s)}。中継の機器${relays.includes(s.id) ? "あり" : "なし"}`;

export const RULES: readonly string[] = [
  "IP ルーター: A・B・C をつなぐ。宛先を1台に決めた送り方は通すが、放送は通さない",
  "中継の機器: 自分のサブネットの放送を受けると、ほかの中継の機器へ1台ずつ宛てて送る。受けた中継の機器は、自分のサブネットに放送し直す。この建物の中継の機器は、互いをみな登録している",
  `数え方: ${GW}・中継の機器・IP ルーターは数えない`,
];

export function bipSheetStage(v: BipVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      ...BIP_SUBNETS.map((s) => `- ${subnetLine(s, v.relays)}`),
      ...RULES.map((r) => `- ${r}`),
    ].join("\n");
  return ["画面の図（確認の上に出ます）:", "", ...CHECK_FACTS.map((l) => `- ${l}`)].join("\n");
}

export function bipSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...BIP_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${PREMISE}`,
    "",
    `画面の上: サブネット A・B・C の機器の一覧（${BIP_SUBNETS.map((s) => `${s.id}: ${names(s)}`).join("／")}）。「中継の機器を置く」の A・B・C のボタン（押すたびに置く・外す）、「Who-Is を送る（範囲なし）」と「${DIRECT.name} を直接読む」のボタン。送ると、機器ごとに「着いた」「着かない」が出ます。最初の状態は、どのためすことにも当たりません。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 4つを終えると: 「${BIP_DONE}」`,
  ].join("\n");
}
