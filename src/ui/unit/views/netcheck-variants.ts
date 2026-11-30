import { ipv4Broadcast, ipv4HostCount, ipv4Network } from "../../../engine";

/**
 * Versions of 1-7 (差し替え版): only the site network changes. Addresses are from the
 * documentation ranges (RFC 5737); the broadcast address and host count come from
 * src/engine/broadcast.ts.
 */
export interface NetcheckVariantInput {
  id: string;
  holdout?: boolean;
  /** The facility network the gateway joins, CIDR. */
  network: string;
}

export const NETCHECK_VARIANT_INPUTS: readonly NetcheckVariantInput[] = [
  { id: "1-4-a", network: "192.0.2.0/24" },
  { id: "1-4-b", network: "198.51.100.0/25" },
  { id: "1-4-c", network: "203.0.113.0/26" },
  { id: "1-4-h", network: "198.51.100.128/25", holdout: true },
];

export interface NetcheckVariant extends NetcheckVariantInput {
  net: string;
  broadcast: string;
  hosts: number;
}

export const NETCHECK_VARIANTS: readonly NetcheckVariant[] = NETCHECK_VARIANT_INPUTS.map((v) => ({
  ...v,
  net: ipv4Network(v.network),
  broadcast: ipv4Broadcast(v.network),
  hosts: ipv4HostCount(v.network),
}));

export const CHECKS = ["permit", "readonly", "broadcast"] as const;
export type CheckKey = (typeof CHECKS)[number];
