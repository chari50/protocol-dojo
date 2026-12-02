/**
 * Unit 8-8: what an OPC UA secure channel protects. OPC 10000-2 §4.8: the security modes are
 * None, Sign and SignAndEncrypt; None only goes with the None policy. Sign adds a signature (an
 * altered message is noticed) but leaves the content readable; SignAndEncrypt also encrypts it.
 * §4.10: the receiver checks the other side's certificate against its trust list and accepts or
 * rejects. §5.1.10: a client counters a rogue server by validating the server's certificate.
 * With the None policy no certificate is exchanged, so nothing tells the real server from another.
 */

export const SEC_POLICIES = ["None", "Basic256Sha256", "Aes256_Sha256_RsaPss"] as const;
export type SecPolicy = (typeof SEC_POLICIES)[number];

export const SEC_MODES = ["None", "Sign", "SignAndEncrypt"] as const;
export type SecMode = (typeof SEC_MODES)[number];

/** The mode a channel actually runs with: the None policy has no other mode (§4.8). */
export function effectiveMode(policy: SecPolicy, mode: SecMode): SecMode {
  if (policy === "None") return "None";
  if (mode === "None") throw new RangeError("None の守り方は、方式 None とだけ組みます");
  return mode;
}

/** Whether someone copying packets on the way can read the value. */
export function readableOnWire(mode: SecMode): boolean {
  return mode !== "SignAndEncrypt";
}

/** Whether the receiver notices a value altered on the way. */
export function alterationNoticed(mode: SecMode): boolean {
  return mode !== "None";
}

export interface OfferedPair {
  policy: string;
  mode: SecMode;
}

/** How many of the offered pairs leave the value readable on the way. */
export function countReadable(pairs: readonly OfferedPair[]): number {
  return pairs.filter((p) => readableOnWire(p.mode)).length;
}

/** How many offered pairs use the given mode. */
export function countMode(pairs: readonly OfferedPair[], mode: SecMode): number {
  return pairs.filter((p) => p.mode === mode).length;
}

export type Peer = "real" | "rogue";
export type TrustSetting = "list" | "any";
export type SessionResult = "connected" | "refused";

/**
 * Whether the client opens the session. `inList`: the certificate the peer shows is in the
 * client's trust list (the real server's is; a rogue machine shows its own). With the None
 * policy no certificate is checked. With `any`, every certificate is accepted.
 */
export function connectTo(policy: SecPolicy, trust: TrustSetting, inList: boolean): SessionResult {
  if (policy === "None" || trust === "any") return "connected";
  return inList ? "connected" : "refused";
}

/** The certificate a peer shows is in the trust list only when it is the real server. */
export function peerInList(peer: Peer): boolean {
  return peer === "real";
}
