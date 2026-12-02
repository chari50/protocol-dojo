/**
 * Unit 5-8: how facility-point-gateway turns a device's own state marks into the sent quality
 * (src/gateway/mapping.py `_quality_for`, with the BACnet wrapper's reads in bacnet/client.py).
 *
 * - OPC UA: the read's StatusCode class. Bad → bad and no value (opcua/client.py returns no value
 *   for a Bad status); Uncertain → uncertain with the value; Good → good.
 * - A read that got no answer → comm_error, value null.
 * - BACnet (bacnet.read_status_flags, default on, reads the object's four state bits with each
 *   presentValue): fault → bad (the value is still sent); else overridden or in-alarm →
 *   uncertain; else out-of-service (the object is taken out of service, its value set by hand)
 *   → uncertain; else good. The value is the one read in every case.
 * - points.csv's valid_min / valid_max (valuecheck.py) only lower good to uncertain afterwards.
 */

export const BACNET_BITS = ["in_alarm", "fault", "overridden", "out_of_service"] as const;
export type BacnetBit = (typeof BACNET_BITS)[number];

export const UA_CLASSES = ["good", "uncertain", "bad"] as const;
export type UaClass = (typeof UA_CLASSES)[number];

export type MappedQuality = "good" | "uncertain" | "bad" | "comm_error";

/** The quality a BACnet presentValue read is sent with, given the bits that are set. */
export function bacnetQuality(bits: readonly BacnetBit[], answered = true): MappedQuality {
  if (!answered) return "comm_error";
  if (bits.includes("fault")) return "bad";
  if (bits.includes("overridden") || bits.includes("in_alarm")) return "uncertain";
  if (bits.includes("out_of_service")) return "uncertain";
  return "good";
}

/** The value sent with a BACnet read: the value read, whatever the bits; null if no answer. */
export function bacnetValue(value: number, answered = true): number | null {
  return answered ? value : null;
}

/** The quality an OPC UA read is sent with: the StatusCode class, or comm_error if no answer. */
export function uaQuality(cls: UaClass | null): MappedQuality {
  if (cls === "bad") return "bad";
  if (cls === null) return "comm_error";
  return cls;
}

/** The value sent with an OPC UA read: none for a Bad status or no answer. */
export function uaValue(value: number, cls: UaClass | null): number | null {
  return cls === null || cls === "bad" ? null : value;
}

/** After points.csv's range check: a value outside [validMin, validMax] lowers good to uncertain. */
export function withRangeCheck(
  q: MappedQuality,
  value: number | null,
  validMin: number,
  validMax: number,
): MappedQuality {
  if (q !== "good" || value === null) return q;
  return value < validMin || value > validMax ? "uncertain" : q;
}
