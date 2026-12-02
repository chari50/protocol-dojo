/**
 * Unit 8-6: what someone copying packets on the way sees of SNMP. A v1/v2c message carries the
 * version, the shared word (in plain text) and the PDU (RFC 1901 §3: the message is version,
 * the word as an OCTET STRING, and the data); requests, responses and Traps are all such messages.
 * A v3 message at authPriv carries no shared word: the user name is readable, the PDU is
 * encrypted (RFC 3414 §1.4.3 privacy), and the keys are never sent.
 */

export const SNMP_VERSIONS = ["v2c", "v3"] as const;
export type SnmpVersion = (typeof SNMP_VERSIONS)[number];

export const PDU_KINDS = ["get", "response", "trap"] as const;
export type PduKind = (typeof PDU_KINDS)[number];

export interface WirePacket {
  version: SnmpVersion;
  kind: PduKind;
}

/** Whether the shared word can be read off the packet. */
export function wordVisible(p: WirePacket): boolean {
  return p.version === "v2c";
}

/**
 * How the packets are counted: `all` is the rule (every v2c message), `requests` counts only the
 * v2c requests (the word thought to go with asking only), `noTrap` forgets the Traps, and
 * `every` counts v3 too (every packet).
 */
export const WIRE_COUNTS = ["all", "requests", "noTrap", "every"] as const;
export type WireCount = (typeof WIRE_COUNTS)[number];

export function countWordVisible(packets: readonly WirePacket[], how: WireCount = "all"): number {
  return packets.filter((p) => {
    if (how === "every") return true;
    if (!wordVisible(p)) return false;
    if (how === "requests") return p.kind === "get";
    if (how === "noTrap") return p.kind !== "trap";
    return true;
  }).length;
}

/** The fields of one packet as someone copying it on the way reads them (触る). */
export interface WireView {
  version: SnmpVersion;
  /** The shared word as sent, or null when the message has no such field (v3). */
  word: string | null;
  /** The v3 user name (readable), or null for v2c. */
  user: string | null;
  /** The PDU as read, or null when it is encrypted. */
  pdu: string | null;
}

export function wireView(version: SnmpVersion, word: string, user: string, pdu: string): WireView {
  return version === "v2c" ? { version, word, user: null, pdu } : { version, word: null, user, pdu: null };
}
