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
