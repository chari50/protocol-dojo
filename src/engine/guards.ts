/**
 * Unit 8-4: three guards on the way of a write to a device, and where an attempt stops.
 *
 * An attempt starts in a program, crosses the network and reaches the device. The guards are
 * checked in that order and the first one that applies stops it:
 *
 * - gateway: the gateway's own program has no write service (facility-point-gateway: read-only
 *   by construction, scripts/check_no_bacnet_writes.sh and scripts/check_readonly_ast.py fail
 *   CI if one is added). It stops only writes the gateway program would send — not another
 *   tool run on the same machine, not another machine.
 * - network: only the gateway's machine reaches the device's port (a rule on the boundary
 *   device). It stops what comes from another machine, whatever it sends.
 * - device: the user (OPC UA) or community (SNMP) the gateway uses is allowed to read only, on
 *   the device's side (OPC 10000-3 §5.6.2 UserAccessLevel; RFC 3415 §3.2 / §4 write view). It
 *   stops a write made with that user, from wherever it comes; not one made with another
 *   (an administrator's) user.
 *
 * A read passes every guard.
 */

export const GUARDS = ["gateway", "network", "device"] as const;
export type Guard = (typeof GUARDS)[number];

/** Where an attempt starts: the gateway program, another tool on the gateway's machine, another machine. */
export type Origin = "gw-program" | "gw-machine" | "other-machine";

export interface WriteAttempt {
  from: Origin;
  /** Whose user (community) it uses on the device. */
  user: "gateway" | "admin";
  op: "read" | "write";
}

export type GuardSet = Readonly<Record<Guard, boolean>>;

export type GuardOutcome = Guard | "read" | "written";

/** Where `a` stops with guards `g` in place: the first guard that applies, or "written" / "read". */
export function stopAt(a: WriteAttempt, g: GuardSet): GuardOutcome {
  if (a.op === "read") return "read";
  if (g.gateway && a.from === "gw-program") return "gateway";
  if (g.network && a.from === "other-machine") return "network";
  if (g.device && a.user === "gateway") return "device";
  return "written";
}

/** Every guard that would stop `a` on its own (the others removed). */
export function stoppedBy(a: WriteAttempt): Guard[] {
  const none: GuardSet = { gateway: false, network: false, device: false };
  return GUARDS.filter((x) => stopAt(a, { ...none, [x]: true }) === x);
}
