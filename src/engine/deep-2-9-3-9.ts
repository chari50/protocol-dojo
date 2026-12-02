/**
 * Scenes and calculations of units 2-9 (opcsub.ts) and 3-9 (bbmd.ts), registered in CALCS
 * (calcs.ts) so `computed:` and TEST_VECTORS are checked against the same data the views use.
 *
 * - 2-9: one point of an OPC UA server whose value changes every 40 ms (OPC_CHANGE_EVERY_MS).
 *   The server will not sample it faster than OPC_MIN_SAMPLING_MS.
 * - 3-9: three IP subnets joined by an IP router. Subnet A is 3-6's 192.0.2.0/24 with its seven
 *   devices (same names, device instances and IP addresses) and the gateway; B and C are this unit's.
 */
import { type BipSubnet, broadcastReach, devicesReached, targetedWhoIsReaches, unicastTarget } from "./bbmd";
import { changesPerCycle, firstCycle, revisedSampling, valuesInWindow } from "./opcsub";

// ---------------------------------------------------------------- 2-9

export const OPC_CHANGE_EVERY_MS = 40;
export const OPC_MIN_SAMPLING_MS = 200;

// ---------------------------------------------------------------- 3-9

export const BIP_SUBNETS: readonly BipSubnet[] = [
  {
    id: "A",
    cidr: "192.0.2.0/24",
    devices: [
      { name: "AHU-1", instance: 1201, ip: "192.0.2.21" },
      { name: "AHU-12", instance: 1202, ip: "192.0.2.102" },
      { name: "AHU-13", instance: 1203, ip: "192.0.2.103" },
      { name: "VAV-31", instance: 3101, ip: "192.0.2.131" },
      { name: "VAV-32", instance: 3102, ip: "192.0.2.132" },
      { name: "VAV-33", instance: 3103, ip: "192.0.2.133" },
      { name: "LP-1", instance: 4001, ip: "192.0.2.141" },
    ],
  },
  {
    id: "B",
    cidr: "198.51.100.0/24",
    devices: [
      { name: "AHU-61", instance: 6101, ip: "198.51.100.61" },
      { name: "AHU-62", instance: 6102, ip: "198.51.100.62" },
      { name: "AHU-63", instance: 6103, ip: "198.51.100.63" },
    ],
  },
  {
    id: "C",
    cidr: "203.0.113.0/24",
    devices: [
      { name: "VAV-71", instance: 7101, ip: "203.0.113.71" },
      { name: "VAV-72", instance: 7102, ip: "203.0.113.72" },
    ],
  },
];

/** The gateway sits on subnet A (3-6's subnet). */
export const BIP_FROM = "A";

// ---------------------------------------------------------------- calcs

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function relaysOf(input: CalcInput): string[] {
  const v = input.relays ?? [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) throw new TypeError("relays は文字の配列");
  return v as string[];
}

const setupOf = (input: CalcInput) => ({
  samplingMs: num(input, "sampling"),
  queueSize: num(input, "queue"),
  publishingMs: num(input, "publishing"),
  changeEveryMs: num(input, "change"),
  minSamplingMs: input.minimum === undefined ? 0 : num(input, "minimum"),
});

export const DEEP_2_9_3_9_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 2-9: values of the item in the first notification. */
  opc_cycle_values: (input) => firstCycle(setupOf(input)).sent.length,
  /** 2-9: values discarded from the full queue in the first notification. */
  opc_cycle_dropped: (input) => firstCycle(setupOf(input)).dropped.length,
  /** 2-9: the sampling interval the server uses. */
  opc_revised: (input) => revisedSampling(num(input, "requested"), num(input, "minimum")),
  /** 2-9: values delivered in a window of whole publishing intervals. */
  opc_window_values: (input) => valuesInWindow(setupOf(input), num(input, "window")),
  /** 2-9: how often the value changes in one publishing interval. */
  opc_changes: (input) => changesPerCycle(num(input, "publishing"), num(input, "change")),
  /** 3-9: devices a broadcast from the gateway's subnet reaches. */
  bip_reached: (input) => devicesReached(BIP_SUBNETS, relaysOf(input), BIP_FROM).length,
  /** 3-9: subnets a broadcast from the gateway's subnet reaches, joined by 「・」. */
  bip_subnets: (input) => broadcastReach(BIP_SUBNETS, relaysOf(input), BIP_FROM).join("・"),
  /** 3-9: whether the product's Who-Is limited to one device reaches it ("yes" / "no"). */
  bip_targeted: (input) =>
    targetedWhoIsReaches(BIP_SUBNETS, relaysOf(input), BIP_FROM, num(input, "instance")) ? "yes" : "no",
  /** 3-9: the device a read sent to one IP address reaches, or "none". */
  bip_unicast: (input) => {
    const ip = input.ip;
    if (typeof ip !== "string") throw new TypeError("ip は文字で書いてください");
    return unicastTarget(BIP_SUBNETS, ip)?.name ?? "none";
  },
};
