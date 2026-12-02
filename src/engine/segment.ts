/**
 * Unit 8-5: networks split at a boundary device, and which connections get through.
 *
 * The boundary device's rules follow NIST SP 800-41 Rev. 1: traffic not expressly permitted is
 * blocked (Executive Summary・§4 "deny by default"), and it keeps a table of the connections a
 * rule let out, so the traffic that answers them passes without a rule of its own (§2.1.2
 * Stateful Inspection). Traffic between two hosts of the same network never crosses the
 * boundary device, so its rules do not see it.
 */

export const ZONES = ["field", "office", "internet"] as const;
export type Zone = (typeof ZONES)[number];

export interface Host {
  name: string;
  zone: Zone;
}

/** One connection: from a host to a host's port. A reply answers the connection `replyTo`. */
export interface Flow {
  id: string;
  from: Host;
  to: Host;
  port: number | null;
  replyTo?: string;
}

/** A pass rule. `from` / `to` name a host or a whole zone; `port` null matches any port. */
export interface PassRule {
  id: string;
  from: string | Zone;
  to: string | Zone;
  port: number | null;
}

/** same-net: never crosses; rule: a rule lets it through; reply: it answers a connection let out. */
export type FlowResult = "same-net" | "rule" | "reply" | "denied";

const side = (h: Host, x: string) => x === h.name || x === h.zone;

/** The first rule that matches `f`, if any. */
export function matchingRule(f: Flow, rules: readonly PassRule[]): PassRule | undefined {
  return rules.find(
    (r) => side(f.from, r.from) && side(f.to, r.to) && (r.port === null || r.port === f.port),
  );
}

/** How `f` fares with `rules` (everything else denied); `flows` holds the connection a reply answers. */
export function flowResult(f: Flow, rules: readonly PassRule[], flows: readonly Flow[]): FlowResult {
  if (f.from.zone === f.to.zone) return "same-net";
  if (f.replyTo !== undefined) {
    const req = flows.find((x) => x.id === f.replyTo);
    if (!req) throw new RangeError(`no connection ${f.replyTo} for reply ${f.id}`);
    return reaches(flowResult(req, rules, flows)) ? "reply" : "denied";
  }
  return matchingRule(f, rules) ? "rule" : "denied";
}

export const reaches = (r: FlowResult) => r !== "denied";

/** How many of `flows` reach the other end. */
export function reachCount(rules: readonly PassRule[], flows: readonly Flow[]): number {
  return flows.filter((f) => reaches(flowResult(f, rules, flows))).length;
}
