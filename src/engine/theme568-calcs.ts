/**
 * Calculations of units 5-6 (clock.ts) and 5-8 (statusmap.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { apparentGapMin, stampMinusReceivedMin, windowReads } from "./clock";
import {
  BACNET_BITS,
  type BacnetBit,
  bacnetQuality,
  bacnetValue,
  UA_CLASSES,
  type UaClass,
  uaQuality,
  uaValue,
  withRangeCheck,
} from "./statusmap";
import { hhmm } from "./tsdb";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function bits(input: CalcInput): BacnetBit[] {
  const v = input.bits;
  if (!Array.isArray(v) || !v.every((b) => (BACNET_BITS as readonly unknown[]).includes(b)))
    throw new TypeError(`bits は ${BACNET_BITS.join("・")} の配列で書いてください`);
  return v as BacnetBit[];
}

function ua(input: CalcInput): UaClass | null {
  const v = input.status;
  if (v === null || v === "none") return null;
  if (!(UA_CLASSES as readonly unknown[]).includes(v))
    throw new TypeError(`status は ${UA_CLASSES.join("・")}・none`);
  return v as UaClass;
}

function window(input: CalcInput) {
  return windowReads(num(input, "from"), num(input, "to"), num(input, "offset"), num(input, "interval"));
}

export const THEME568_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 5-6: minutes after read A that read B appears in the DB (negative: before A). */
  clock_gap: (input) =>
    apparentGapMin(
      { realMin: num(input, "a_real"), offsetMin: num(input, "a_offset") },
      { realMin: num(input, "b_real"), offsetMin: num(input, "b_offset") },
    ),
  /** 5-6: gateway_ts − received_ts (minutes), sent at once. */
  clock_stamp_minus_received: (input) => stampMinusReceivedMin(num(input, "offset")),
  /** 5-6: reads whose gateway_ts falls in [from, to). */
  clock_window_count: (input) => window(input).count,
  /** 5-6: the true time of the first read in the window ("hh:mm"). */
  clock_window_first: (input) => hhmm(window(input).firstReal),
  /** 5-6: the true time of the last read in the window ("hh:mm"). */
  clock_window_last: (input) => hhmm(window(input).lastReal),
  /** 5-8: the quality of a BACnet read with these bits set (range check after, if given). */
  bac_quality: (input) => {
    const q = bacnetQuality(bits(input));
    if (input.valid_min === undefined) return q;
    return withRangeCheck(q, num(input, "value"), num(input, "valid_min"), num(input, "valid_max"));
  },
  /** 5-8: the value sent with a BACnet read ("null" if no answer). */
  bac_value: (input) => bacnetValue(num(input, "value"), input.answered !== false) ?? "null",
  /** 5-8: the quality of an OPC UA read with this StatusCode class ("none": no answer). */
  ua_quality: (input) => uaQuality(ua(input)),
  /** 5-8: the value sent with an OPC UA read ("null" when none is sent). */
  ua_value: (input) => uaValue(num(input, "value"), ua(input)) ?? "null",
};
