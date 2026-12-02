/**
 * Calculations of units 6-5 (schema.ts) and 6-6 (mqtt.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { forwardedTo, readsIn, SEND_METHODS, type SendMethod, sendsFor } from "./mqtt";
import {
  BUMPS,
  type Bump,
  bumpVersion,
  misreadValue,
  neededBump,
  receive,
  SCHEMA_CHANGES,
  type SchemaChange,
} from "./schema";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string") throw new TypeError(`${key} は文字で書いてください`);
  return v;
}

function oneOf<T extends string>(input: CalcInput, key: string, list: readonly T[]): T {
  const v = input[key];
  if (!(list as readonly unknown[]).includes(v)) throw new TypeError(`${key} は ${list.join("・")}`);
  return v as T;
}

function topics(input: CalcInput): string[][] {
  const v = input.subs;
  if (!Array.isArray(v) || !v.every((t) => Array.isArray(t) && t.every((x) => typeof x === "string")))
    throw new TypeError("subs はアプリごとのトピックの配列の配列で書いてください");
  return v as string[][];
}

export const THEME656_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 6-5: the version after a bump ("1.1" + minor → "1.2"). */
  schema_bump: (input) => bumpVersion(str(input, "from"), oneOf<Bump>(input, "bump", BUMPS)),
  /** 6-5: the bump a change needs (ADR 0012). */
  schema_needed: (input) => neededBump(oneOf<SchemaChange>(input, "change", SCHEMA_CHANGES)),
  /** 6-5: what the receiver does with the item (read・misread・missing・held). */
  schema_outcome: (input) =>
    receive(
      num(input, "receiver"),
      str(input, "version"),
      oneOf<SchemaChange>(input, "change", SCHEMA_CHANGES),
    ),
  /** 6-5: the number drawn when a ×factor integer is read as the plain value. */
  schema_misread: (input) => misreadValue(num(input, "value"), num(input, "factor")),
  /** 6-6: requests the gateway sends in `duration` minutes. */
  mqtt_sends: (input) =>
    sendsFor(
      oneOf<SendMethod>(input, "method", SEND_METHODS),
      readsIn(num(input, "duration"), num(input, "interval"), input.include_end === true),
      num(input, "apps"),
    ),
  /** 6-6: how many apps the MQTT server forwards a message on `topic` to. */
  mqtt_forwarded: (input) =>
    forwardedTo(
      str(input, "topic"),
      topics(input).map((t, i) => ({ app: `app${i}`, topics: t })),
    ).length,
};
