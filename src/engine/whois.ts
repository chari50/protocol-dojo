import { ipv4Reaches } from "./broadcast";

/**
 * Who-Is with a device instance range (unit 3-6). Who-Is is a broadcast: it reaches every
 * device on the subnet whatever the range (broadcast.ts, unit 1-9). A device answers only
 * when its device instance is inside the range, both limits included; without a range every
 * device answers. The comparison follows bacpypes3 (the BACnet library facility-point-gateway
 * uses): a device stays silent when its instance is below the low limit or above the high
 * limit (service/device.py do_WhoIsRequest), and the limits are 0..4194303.
 *
 * A read sent to a device's own IP address is not a broadcast: only that device gets it.
 */

export const INSTANCE_MAX = 4194303;

export interface BacnetDevice {
  name: string;
  instance: number;
  ip: string;
}

export interface WhoIsRange {
  low: number;
  high: number;
}

export interface WhoIsResult {
  /** Devices the broadcast reaches (the same subnet). */
  reached: string[];
  /** Devices that answer, in the order given. */
  replies: string[];
}

function checkRange(r: WhoIsRange): void {
  for (const n of [r.low, r.high])
    if (!Number.isInteger(n) || n < 0 || n > INSTANCE_MAX)
      throw new RangeError(`device instance limit out of range: ${n}`);
  if (r.low > r.high) throw new RangeError(`low > high: ${r.low} > ${r.high}`);
}

/** Whether a device with `instance` answers a Who-Is with `range` (null: no range). */
export function answersWhoIs(instance: number, range: WhoIsRange | null): boolean {
  if (range === null) return true;
  checkRange(range);
  return instance >= range.low && instance <= range.high;
}

/** A Who-Is broadcast on `cidr`: who it reaches and who answers. */
export function whoIs(devices: readonly BacnetDevice[], cidr: string, range: WhoIsRange | null): WhoIsResult {
  if (range) checkRange(range);
  const reached = devices.filter((d) => ipv4Reaches(cidr, d.ip));
  return {
    reached: reached.map((d) => d.name),
    replies: reached.filter((d) => answersWhoIs(d.instance, range)).map((d) => d.name),
  };
}

/** A read sent to `ip` directly: only the device at that address gets it. */
export function directRead(devices: readonly BacnetDevice[], ip: string): string[] {
  return devices.filter((d) => d.ip === ip).map((d) => d.name);
}
