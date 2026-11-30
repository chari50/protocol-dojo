import { ipv4Broadcast, ipv4HostCount, ipv4Network, ipv4Reaches } from "../../../engine";

/**
 * Unit 1-5 「IPアドレスと届く範囲」. Only inputs are written here: the network the 予想
 * asks about, and the base the 触る network is drawn on. Addresses are from the
 * documentation ranges (RFC 5737). Which device a broadcast reaches, the broadcast address
 * and the host count come from src/engine/broadcast.ts.
 */

/** The two lengths the learner switches between in 触る. */
export const PREFIXES = [24, 26] as const;
export type Prefix = (typeof PREFIXES)[number];

/** Last number of the gateway's address and of the five devices on the wire. */
export const GW_HOST = 10;
export const DEVICE_HOSTS = [20, 45, 70, 130, 200] as const;

export interface SubnetVariantInput {
  id: string;
  holdout?: boolean;
  /** The network of the 予想, CIDR. */
  network: string;
  /** First three numbers of every address drawn in 触る. */
  base: string;
}

export const SUBNET_VARIANT_INPUTS: readonly SubnetVariantInput[] = [
  { id: "1-5-a", network: "192.0.2.0/24", base: "192.0.2" },
  { id: "1-5-b", network: "198.51.100.0/25", base: "198.51.100" },
  { id: "1-5-h", network: "203.0.113.0/26", base: "203.0.113", holdout: true },
];

export interface SubnetVariant extends SubnetVariantInput {
  net: string;
  prefix: number;
  hosts: number;
  broadcast: string;
}

export const SUBNET_VARIANTS: readonly SubnetVariant[] = SUBNET_VARIANT_INPUTS.map((v) => ({
  ...v,
  net: ipv4Network(v.network),
  prefix: Number(v.network.split("/")[1]),
  hosts: ipv4HostCount(v.network),
  broadcast: ipv4Broadcast(v.network),
}));

export const subnetVars = (v: SubnetVariant): Record<string, string> => ({
  net: v.net,
  prefix: String(v.prefix),
  hosts: String(v.hosts),
  size: String(v.hosts + 2),
  broadcast: v.broadcast,
  gw: `${v.base}.${GW_HOST}`,
});

/** The gateway's subnet in 触る at a prefix length: "192.0.2.0/26". */
export const touchNet = (base: string, prefix: Prefix): string => ipv4Network(`${base}.${GW_HOST}/${prefix}`);

/** What a broadcast from the gateway reaches at a prefix length, from the engine. */
export function reach(base: string, prefix: Prefix) {
  const net = touchNet(base, prefix);
  return {
    net,
    broadcast: ipv4Broadcast(net),
    hosts: ipv4HostCount(net),
    devices: DEVICE_HOSTS.map((h) => ({
      host: h,
      ip: `${base}.${h}`,
      hit: ipv4Reaches(net, `${base}.${h}`),
    })),
  };
}

export interface SubnetProgress {
  prefix: Prefix;
  /** The prefix of the last broadcast sent at the current prefix, or null when none since the switch. */
  sentAt: Prefix | null;
  /** Prefix lengths a broadcast was sent at. */
  sent: Prefix[];
  done: boolean;
}

const isPrefix = (x: unknown): x is Prefix => x === 24 || x === 26;

/** The switch, and which lengths a broadcast was sent at, from the `subnet` actions (read defensively). */
export function subnetProgress(actions: readonly Record<string, unknown>[]): SubnetProgress {
  let prefix: Prefix = 24;
  let sentAt: Prefix | null = null;
  const sent: Prefix[] = [];
  for (const a of actions) {
    if (a.action !== "subnet" || !isPrefix(a.prefix)) continue;
    if (a.prefix !== prefix) sentAt = null;
    prefix = a.prefix;
    if (a.send === true) {
      sentAt = prefix;
      if (!sent.includes(prefix)) sent.push(prefix);
    }
  }
  return { prefix, sentAt, sent, done: PREFIXES.every((p) => sent.includes(p)) };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const subnetWords = (v: Pick<SubnetVariant, "base">): [string, string][] => [
  ["ゲートウェイ", "この画面のゲートウェイは、1-1 の中継機です（ルーターのことではありません）。"],
  [
    "IPアドレス",
    `ネットにつながる機械1台ごとの住所です。この画面の機器は ${v.base}. のあとの数だけが違います。`,
  ],
  [
    "サブネット",
    "同じネットとみなす住所の範囲です。/ のあとの数は、住所の頭の何ビットがそろっているかを表します。数が大きいほど、範囲はせまくなります。",
  ],
  [
    "放送（ブロードキャスト）",
    "範囲のいちばん後ろの住所（放送の宛先）に1回で送る知らせです。同じスイッチの機器には信号が着き、同じサブネットの機器だけが受け取ります。",
  ],
];

/** What the 触る screen says after a broadcast at each length (for the question sheet). */
export function subnetSentText(v: Pick<SubnetVariant, "base">, prefix: Prefix): string {
  const r = reach(v.base, prefix);
  const hit = r.devices.filter((d) => d.hit);
  return `範囲は ${r.net}（最大 ${r.hosts}台）。受け取ったのは ${hit.map((d) => `.${d.host}`).join("・")} です。`;
}

/** The 触る screen as text for `npm run sheet` (ことば, the controls, what each broadcast shows). */
export function subnetSheetTouch(v: SubnetVariant): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...subnetWords(v).map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面: 長さの切り替え（${PREFIXES.map((p) => `/${p}`).join("・")}）、表示（範囲・放送の宛先・最大の台数）、「放送を送る」ボタン、同じ線につながったゲートウェイ（.${GW_HOST}）と5台の機器（${DEVICE_HOSTS.map((h) => `.${h}`).join("・")}）の絵。最初は /24 です。「放送を送る」を押すと、受け取った機器に線が引かれ、「/24 では、5台のうち N台が受け取りました。」と出ます。両方の長さで送ると次へ進めます。`,
    "",
    "送った長さごとに一覧に出る文:",
    "",
    ...PREFIXES.map((p) => `- /${p}: 「${subnetSentText(v, p)}」`),
  ].join("\n");
}
