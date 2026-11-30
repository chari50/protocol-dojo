/**
 * IPv4 broadcast scope (unit 1-9): a directed broadcast such as BACnet Who-Is sent to the
 * subnet's broadcast address reaches every host on that subnet.
 */

function parseIpv4(ip: string): number {
  const parts = ip.split(".");
  if (parts.length !== 4) throw new RangeError(`not an IPv4 address: ${ip}`);
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) throw new RangeError(`not an IPv4 address: ${ip}`);
    const o = Number(p);
    if (o > 255) throw new RangeError(`not an IPv4 address: ${ip}`);
    n = n * 256 + o;
  }
  return n;
}

const toIpv4 = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");

function parseCidr(cidr: string): { base: number; prefix: number } {
  const [ip, len] = cidr.split("/");
  const prefix = Number(len);
  if (!ip || !/^\d{1,2}$/.test(len ?? "") || prefix < 0 || prefix > 30)
    throw new RangeError(`not an IPv4 network (prefix 0–30): ${cidr}`);
  const size = 2 ** (32 - prefix);
  const base = Math.floor(parseIpv4(ip) / size) * size;
  return { base, prefix };
}

/** "192.0.2.0/24" → "192.0.2.255". */
export function ipv4Broadcast(cidr: string): string {
  const { base, prefix } = parseCidr(cidr);
  return toIpv4(base + 2 ** (32 - prefix) - 1);
}

/** Usable host addresses on the network (all but the network and broadcast address). */
export function ipv4HostCount(cidr: string): number {
  const { prefix } = parseCidr(cidr);
  return 2 ** (32 - prefix) - 2;
}

/**
 * Whether the host `ip` takes a broadcast sent on `cidr` as its own (unit 1-5). The signal
 * reaches every device on the same switch, but a host keeps it only when it is on the same
 * network (RFC 1122 §3.2.1.3), i.e. "ip/prefix" has the same network as `cidr`. The network and
 * broadcast addresses themselves are not hosts.
 */
export function ipv4Reaches(cidr: string, ip: string): boolean {
  const { base, prefix } = parseCidr(cidr);
  const n = parseIpv4(ip);
  const size = 2 ** (32 - prefix);
  return n > base && n < base + size - 1;
}

/** The network written in canonical form: "192.0.2.77/24" → "192.0.2.0/24". */
export function ipv4Network(cidr: string): string {
  const { base, prefix } = parseCidr(cidr);
  return `${toIpv4(base)}/${prefix}`;
}
