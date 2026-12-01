import { matchesMeter } from "./engvalue";
import { type ModbusDeviceMap, type ModbusReply, modbusRead } from "./modbus-table";

/**
 * Checking a register list against the real device (unit 3-5). A register list may be
 * shifted from what the device holds (an older version, a row added or left out). Reading a
 * wrong address does not fail when something is there: the device answers with that other
 * point's value (modbusRead, 3-2). Only a value known from outside — a handheld meter — tells
 * the two apart; a plausible range does not, because the neighbour is plausible too.
 *
 * Holding registers, function code 03, 0-based addresses as in points.csv.
 */

const FC_HOLDING = 3;

/** What reading the address gives: the value there, or exception 02 when nothing is there. */
export function readAt(device: ModbusDeviceMap, address: number): ModbusReply {
  return modbusRead(device, FC_HOLDING, address);
}

/** The value read at `address`, or null when the device answers with an exception. */
export function valueAt(device: ModbusDeviceMap, address: number): number | null {
  const r = readAt(device, address);
  return r.kind === "value" ? r.value : null;
}

/** Whether the value at `address` agrees with the meter within `tolerance`. */
export function agreesAt(
  device: ModbusDeviceMap,
  address: number,
  meter: number,
  tolerance: number,
): boolean {
  const v = valueAt(device, address);
  return v !== null && matchesMeter(v, meter, tolerance);
}

/** Whether a value is inside a plausible range (what a range check alone looks at). */
export function inValidRange(value: number, min: number, max: number): boolean {
  if (min > max) throw new RangeError(`min > max: ${min} > ${max}`);
  return value >= min && value <= max;
}

/**
 * The address next to `address` (±1 first, then ±2 … up to `reach`) whose value agrees with
 * the meter, or null. When both sides agree at the same distance, null: the meter cannot tell.
 */
export function agreeingNeighbour(
  device: ModbusDeviceMap,
  address: number,
  meter: number,
  tolerance: number,
  reach = 1,
): number | null {
  for (let d = 1; d <= reach; d++) {
    const hits = [address - d, address + d].filter((a) => a >= 0 && agreesAt(device, a, meter, tolerance));
    if (hits.length === 1) return hits[0] ?? null;
    if (hits.length > 1) return null;
  }
  return null;
}
