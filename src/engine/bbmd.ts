/**
 * Unit 3-9: a BACnet/IP broadcast and the IP subnets it reaches.
 *
 * - An IP router passes a datagram sent to one address but not a broadcast, so a broadcast
 *   stays on the sender's subnet (1-5's NET-BCAST).
 * - A relay (BBMD) on a subnet takes the broadcasts of its subnet and sends them, one address
 *   at a time, to the relays in its table; each of those broadcasts them again on its own
 *   subnet. In this model every relay lists every other relay (bacpypes3 0.0.110
 *   ipv4/service.py `BIPBBMD`: Original-Broadcast-NPDU → Forwarded-NPDU to each BDT peer).
 * - A sender on a subnet with no relay reaches only its own subnet, whatever the other subnets
 *   have (the relays never hear its broadcast).
 */
import { ipv4Reaches } from "./broadcast";

export interface BipDevice {
  name: string;
  instance: number;
  ip: string;
}

export interface BipSubnet {
  id: string;
  cidr: string;
  devices: readonly BipDevice[];
}

/** Ids of the subnets a broadcast sent on `from` reaches, in the given order. */
export function broadcastReach(
  subnets: readonly BipSubnet[],
  relays: readonly string[],
  from: string,
): string[] {
  if (!subnets.some((s) => s.id === from)) throw new RangeError(`サブネット ${from} がありません`);
  const relayed = relays.includes(from);
  return subnets.filter((s) => s.id === from || (relayed && relays.includes(s.id))).map((s) => s.id);
}

/** The devices a broadcast sent on `from` reaches. */
export function devicesReached(
  subnets: readonly BipSubnet[],
  relays: readonly string[],
  from: string,
): BipDevice[] {
  const ids = broadcastReach(subnets, relays, from);
  return subnets.filter((s) => ids.includes(s.id)).flatMap((s) => [...s.devices]);
}

/** The subnet holding this IP address, or null. */
export function subnetOf(subnets: readonly BipSubnet[], ip: string): BipSubnet | null {
  return subnets.find((s) => ipv4Reaches(s.cidr, ip)) ?? null;
}

/** A read sent to one IP address: the device there, whatever the relays (IP routes it). */
export function unicastTarget(subnets: readonly BipSubnet[], ip: string): BipDevice | null {
  return subnetOf(subnets, ip)?.devices.find((d) => d.ip === ip) ?? null;
}

/** Whether a Who-Is limited to `instance`..`instance`, sent on `from`, reaches that device. */
export function targetedWhoIsReaches(
  subnets: readonly BipSubnet[],
  relays: readonly string[],
  from: string,
  instance: number,
): boolean {
  return devicesReached(subnets, relays, from).some((d) => d.instance === instance);
}
