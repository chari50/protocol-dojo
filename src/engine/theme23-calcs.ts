/**
 * Calculations of units 2-5, 3-5 and 3-6, registered in CALCS (calcs.ts) so `computed:` and
 * TEST_VECTORS are checked against the same functions the views use (L-270).
 */
import {
  planReadBlocks,
  readQuantityReply,
  refreshSeconds,
  registersCovered,
  registersDelivered,
  requestQuantities,
  requestsFor,
  roundFits,
  roundSeconds,
  sendablePerSecond,
} from "./bulk";
import type { ModbusDeviceMap } from "./modbus-table";
import { agreeingNeighbour, agreesAt, readAt } from "./verify";
import { type BacnetDevice, whoIs } from "./whois";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string" || v === "") throw new TypeError(`${key} は文字列で書いてください`);
  return v;
}

/** 3-5: `values` maps a 0-based address (as a key) to the value the device holds there. */
export function holdingMap(values: unknown): ModbusDeviceMap {
  if (!values || typeof values !== "object" || Array.isArray(values))
    throw new TypeError("values は { アドレス: 値 } で書いてください");
  const out: Record<number, number> = {};
  for (const [k, v] of Object.entries(values)) {
    const a = Number(k);
    if (!Number.isInteger(a) || a < 0 || typeof v !== "number")
      throw new TypeError(`values の ${k} が読めません`);
    out[a + 1] = v;
  }
  return { holding_register: out };
}

/** 3-6: `devices` is a list of { instance, ip }. */
function devicesOf(input: CalcInput): BacnetDevice[] {
  const list = input.devices;
  if (!Array.isArray(list)) throw new TypeError("devices は配列です");
  return list.map((d, i) => {
    const o = d && typeof d === "object" ? (d as Record<string, unknown>) : {};
    if (typeof o.instance !== "number" || typeof o.ip !== "string")
      throw new TypeError(`devices の ${i + 1} 件目に instance と ip を書いてください`);
    return { name: String(o.instance), instance: o.instance, ip: o.ip };
  });
}
function rangeOf(input: CalcInput) {
  if (input.low === undefined && input.high === undefined) return null;
  return { low: num(input, "low"), high: num(input, "high") };
}

export const THEME23_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 2-5: requests for `points` registers in a row, `per` at a time. */
  bulk_requests: (input) => requestsFor(num(input, "points"), num(input, "per")),
  /** 2-5: registers `requests` requests of `per` can carry. */
  bulk_covered: (input) => registersCovered(num(input, "per"), num(input, "requests")),
  /** 2-5: seconds for one round of `requests`, one at a time. */
  bulk_round_s: (input) => roundSeconds(num(input, "requests"), num(input, "seconds")),
  /** 2-5: whether one round of `points` read `per` at a time fits in `interval`. */
  bulk_fits: (input) =>
    roundFits(
      roundSeconds(requestsFor(num(input, "points"), num(input, "per")), num(input, "seconds")),
      num(input, "interval"),
    )
      ? "収まる"
      : "収まらない",
  /** 2-5: the reply to a read of `quantity` holding registers. */
  bulk_reply: (input) => {
    const r = readQuantityReply(num(input, "quantity"));
    return r.kind === "values" ? `値 ${r.count} 個` : `例外 ${String(r.code).padStart(2, "0")}`;
  },
  /** 2-5: requests for the registers `first`..`last` (one point each) with blocks of `max`. */
  bulk_blocks: (input) => {
    const first = num(input, "first");
    const last = num(input, "last");
    const gap = Array.isArray(input.skip)
      ? (input.skip as unknown[]).filter((x) => typeof x === "number")
      : [];
    const addresses: number[] = [];
    for (let a = first; a <= last; a++) if (!gap.includes(a)) addresses.push(a);
    return planReadBlocks(addresses, num(input, "max")).length;
  },
  /** 2-5: registers the last request asks for when `points` in a row are read `per` at a time. */
  bulk_last: (input) => requestQuantities(num(input, "points"), num(input, "per")).at(-1) ?? 0,
  /** 2-5: registers that arrive in one round of `points` read `per` at a time. */
  bulk_delivered: (input) => registersDelivered(num(input, "points"), num(input, "per")),
  /** 2-5: requests one device can answer in a second, each answered after `seconds`. */
  bulk_sendable: (input) => sendablePerSecond(num(input, "seconds")),
  /** 2-5: seconds between round starts when a round of `round` s runs on `interval` s ticks. */
  bulk_refresh_s: (input) => refreshSeconds(num(input, "round"), num(input, "interval")),
  /** 3-5: what reading `address` gives: the value, or 例外 02. */
  verify_read: (input) => {
    const r = readAt(holdingMap(input.values), num(input, "address"));
    return r.kind === "value" ? r.value : `例外 ${String(r.code).padStart(2, "0")}`;
  },
  /** 3-5: whether the value at `address` agrees with the meter. */
  verify_agrees: (input) =>
    agreesAt(holdingMap(input.values), num(input, "address"), num(input, "meter"), num(input, "tolerance"))
      ? "合う"
      : "合わない",
  /** 3-5: the neighbouring address that agrees with the meter, or なし. */
  verify_neighbour: (input) =>
    agreeingNeighbour(
      holdingMap(input.values),
      num(input, "address"),
      num(input, "meter"),
      num(input, "tolerance"),
    ) ?? "なし",
  /** 3-6: devices answering a Who-Is on `cidr` (no low/high: no range). */
  whois_replies: (input) => whoIs(devicesOf(input), str(input, "cidr"), rangeOf(input)).replies.length,
  /** 3-6: devices the Who-Is broadcast reaches. */
  whois_reached: (input) => whoIs(devicesOf(input), str(input, "cidr"), rangeOf(input)).reached.length,
};
