import { busyShare } from "./incident";

/**
 * Reading many registers per request (unit 2-5). A Modbus read of holding registers
 * (function code 03) asks for 1 to 125 registers (Modbus Application Protocol V1.1b3 §6.3,
 * "Quantity of Registers … 1 to 125 (0x7D)"); a quantity outside that range is answered with
 * exception 03 ILLEGAL DATA VALUE (§6.3 Figure 13, §7).
 *
 * The gateway reads one device's requests one at a time (facility-point-gateway reads the
 * points of the same device serially, config/models.py max_concurrent_devices), so one round
 * over the points takes requests × seconds per request. When that is longer than the read
 * interval, the round overruns it (the product's scheduler logs "overran its interval" and
 * skips the missed ticks, scheduler.py).
 *
 * Seconds are handled in whole milliseconds so 500 × 0.05 s gives exactly 25 s.
 */

/** Largest quantity of registers in one read of function code 03 / 04 (§6.3, §6.4). */
export const MAX_READ_REGISTERS = 125;

/** Exception 03 ILLEGAL DATA VALUE (§7): a quantity outside 1..125. */
export const ILLEGAL_DATA_VALUE = 3;

/** facility-point-gateway's default largest block (ModbusDeviceConfig.max_block_registers). */
export const PRODUCT_BLOCK_DEFAULT = 64;

export type QuantityReply = { kind: "values"; count: number } | { kind: "exception"; code: number };

/** The reply to one read of `quantity` registers (all of them present on the device). */
export function readQuantityReply(quantity: number): QuantityReply {
  if (!Number.isInteger(quantity)) throw new RangeError(`quantity must be a whole number: ${quantity}`);
  if (quantity < 1 || quantity > MAX_READ_REGISTERS) return { kind: "exception", code: ILLEGAL_DATA_VALUE };
  return { kind: "values", count: quantity };
}

export interface ReadBlock {
  /** 0-based address of the first register. */
  start: number;
  count: number;
}

/**
 * Requests for one-register points at `addresses`, `max` registers at most per request:
 * runs of consecutive addresses are merged and cut at `max`; a gap is never bridged (the
 * same rule as facility-point-gateway's modbus/blocks.py plan_blocks, which never reads a
 * register that is not in points.csv). Ascending by address.
 */
export function planReadBlocks(addresses: readonly number[], max: number): ReadBlock[] {
  if (!Number.isInteger(max) || max < 1) throw new RangeError(`max must be a whole number ≥ 1: ${max}`);
  const sorted = [...new Set(addresses)].sort((a, b) => a - b);
  const out: ReadBlock[] = [];
  for (const a of sorted) {
    if (!Number.isInteger(a) || a < 0 || a > 0xffff) throw new RangeError(`not an address: ${a}`);
    const last = out.at(-1);
    if (last && a === last.start + last.count && last.count < max) last.count += 1;
    else out.push({ start: a, count: 1 });
  }
  return out;
}

/** Requests needed for `points` registers in a row, `perRequest` at a time. */
export function requestsFor(points: number, perRequest: number): number {
  if (!Number.isInteger(points) || points < 0) throw new RangeError("points must be a whole number ≥ 0");
  if (!Number.isInteger(perRequest) || perRequest < 1) throw new RangeError("perRequest must be ≥ 1");
  return Math.ceil(points / perRequest);
}

/** Registers that `requests` requests of `perRequest` each can carry. */
export function registersCovered(perRequest: number, requests: number): number {
  if (!Number.isInteger(perRequest) || perRequest < 1) throw new RangeError("perRequest must be ≥ 1");
  if (!Number.isInteger(requests) || requests < 0) throw new RangeError("requests must be ≥ 0");
  return perRequest * requests;
}

/** Seconds for one round: `requests` sent one at a time, each answered after `secondsPerRequest`. */
export function roundSeconds(requests: number, secondsPerRequest: number): number {
  if (!Number.isInteger(requests) || requests < 0) throw new RangeError("requests must be ≥ 0");
  if (!(secondsPerRequest > 0)) throw new RangeError("secondsPerRequest must be > 0");
  return (requests * Math.round(secondsPerRequest * 1000)) / 1000;
}

/** Whether one round fits in the read interval (the product only warns when it takes longer). */
export function roundFits(roundS: number, intervalS: number): boolean {
  if (!(intervalS > 0)) throw new RangeError("interval must be > 0");
  return roundS <= intervalS;
}

/**
 * The quantity of each request that reads `points` registers in a row, `perRequest` at a time:
 * every request asks for `perRequest` except the last, which asks for the rest
 * (points − perRequest × (requests − 1)). 500 at 126 is 126, 126, 126 and 122.
 */
export function requestQuantities(points: number, perRequest: number): number[] {
  const n = requestsFor(points, perRequest);
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? perRequest : points - perRequest * (n - 1)));
}

/** Registers that arrive in one round: the requests whose quantity the device accepts (§6.3). */
export function registersDelivered(points: number, perRequest: number): number {
  return requestQuantities(points, perRequest).reduce((sum, q) => {
    const r = readQuantityReply(q);
    return r.kind === "values" ? sum + r.count : sum;
  }, 0);
}

/** Requests one device can answer in a second when each waits `secondsPerRequest` for its answer. */
export function sendablePerSecond(secondsPerRequest: number): number {
  if (!(secondsPerRequest > 0)) throw new RangeError("secondsPerRequest must be > 0");
  return Math.floor(1000 / Math.round(secondsPerRequest * 1000));
}

/**
 * Seconds from one round's start to the next when rounds start on interval ticks: the
 * scheduler finishes the round, then skips every tick at or before now
 * (facility-point-gateway scheduler.py `while next_tick <= now`), so a round of exactly
 * 25 s at 1 s ticks starts the next one at 26 s.
 */
export function refreshSeconds(roundS: number, intervalS: number): number {
  if (!(intervalS > 0)) throw new RangeError("interval must be > 0");
  if (!(roundS >= 0)) throw new RangeError("round must be ≥ 0");
  const ms = Math.round(intervalS * 1000);
  return ((Math.floor(Math.round(roundS * 1000) / ms) + 1) * ms) / 1000;
}

/** The share (0..) of the device's time spent answering the gateway (8-1's busyShare). */
export const deviceShare = (requests: number, intervalS: number, secondsPerRequest: number): number =>
  busyShare(requests, intervalS, secondsPerRequest);
