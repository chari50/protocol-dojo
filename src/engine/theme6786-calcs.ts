/**
 * Calculations of units 6-7 (mqttcut.ts) and 8-6 (snmpwire.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import {
  CUT_POINTS,
  type CutPoint,
  copiesDelivered,
  DELIVERY_LEVELS,
  type DeliveryLevel,
  readsWhileDown,
  valuesDelivered,
} from "./mqttcut";
import {
  countWordVisible,
  PDU_KINDS,
  type PduKind,
  SNMP_VERSIONS,
  type SnmpVersion,
  WIRE_COUNTS,
  type WireCount,
  type WirePacket,
} from "./snmpwire";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function level(input: CalcInput): DeliveryLevel {
  const v = input.level;
  if (!(DELIVERY_LEVELS as readonly unknown[]).includes(v)) throw new TypeError("level は 0・1・2");
  return v as DeliveryLevel;
}

function oneOf<T extends string>(input: CalcInput, key: string, list: readonly T[]): T {
  const v = input[key];
  if (!(list as readonly unknown[]).includes(v)) throw new TypeError(`${key} は ${list.join("・")}`);
  return v as T;
}

/** packets: [[version, kind], …] such as [["v2c", "get"], ["v3", "response"]]. */
function packets(input: CalcInput): WirePacket[] {
  const v = input.packets;
  if (!Array.isArray(v)) throw new TypeError("packets は [版, 種類] の配列で書いてください");
  return v.map((p) => {
    if (
      !Array.isArray(p) ||
      !(SNMP_VERSIONS as readonly unknown[]).includes(p[0]) ||
      !(PDU_KINDS as readonly unknown[]).includes(p[1])
    )
      throw new TypeError("packets の1つは [v2c か v3, get・response・trap]");
    return { version: p[0] as SnmpVersion, kind: p[1] as PduKind };
  });
}

export const THEME6786_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 6-7: distinct values that reach the MQTT server when the line drops once. */
  qos_delivered: (input) =>
    valuesDelivered(num(input, "reads"), level(input), {
      cutAfter: num(input, "cut_after"),
      backAt: num(input, "back_at"),
    }),
  /** 6-7: reads made while the line was down (dropped without an outbox). */
  qos_down_reads: (input) =>
    readsWhileDown(num(input, "reads"), { cutAfter: num(input, "cut_after"), backAt: num(input, "back_at") })
      .length,
  /** 6-7 触る: times the subscribed app gets the value published right before the cut. */
  qos_copies: (input) => copiesDelivered(level(input), oneOf<CutPoint>(input, "cut", CUT_POINTS)),
  /** 8-6: packets whose shared word can be read on the way, counted as `how`. */
  wire_word_visible: (input) =>
    countWordVisible(
      packets(input),
      input.how === undefined ? "all" : oneOf<WireCount>(input, "how", WIRE_COUNTS),
    ),
};
