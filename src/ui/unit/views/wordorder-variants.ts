import {
  combineWords,
  encodeWords,
  formatReading,
  matchesReference,
  type Registers,
  WORD_ORDERS,
  type WordOrder,
} from "../../../engine";

/**
 * Versions of 4-4 (差し替え版). Only the inputs are written here: the temperature the
 * sensor holds, the hand-held thermometer reading, the word order the device uses, and
 * the (wrong) order the gateway starts with. Register values and every decoded number
 * come from src/engine/wordorder.ts.
 */
export interface VariantInput {
  id: string;
  /** Temperature the controller holds, in ℃ (stored as float32). */
  value: number;
  /** What a hand-held thermometer shows next to the sensor, in ℃. */
  measured: number;
  /** The word order this device really uses. */
  deviceOrder: WordOrder;
  /** The order the gateway is set to when the learner first sees the controller. */
  startOrder: WordOrder;
  /** Kept back for spaced review; never shown while learning. */
  holdout?: boolean;
}

export const VARIANT_INPUTS: readonly VariantInput[] = [
  { id: "1-1-a", value: 23.5, measured: 23.4, deviceOrder: "ABCD", startOrder: "CDAB" },
  { id: "1-1-b", value: 21.8, measured: 21.6, deviceOrder: "CDAB", startOrder: "ABCD" },
  { id: "1-1-c", value: 24.6, measured: 24.8, deviceOrder: "ABCD", startOrder: "DCBA" },
  { id: "1-1-h", value: 18.6, measured: 18.5, deviceOrder: "BADC", startOrder: "ABCD", holdout: true },
];

/** How far from the hand-held reading still counts as 「実測と合う」, in ℃. */
export const MATCH_TOLERANCE = 1;

export interface Variant extends VariantInput {
  registers: Registers;
  /** What the cloud screen shows (decoded with the device's order). */
  cloud: string;
  decode(order: WordOrder): { value: number; text: string; matches: boolean };
}

export function buildVariant(input: VariantInput): Variant {
  const registers = encodeWords(input.value, input.deviceOrder);
  const decode = (order: WordOrder) => {
    const value = combineWords(registers, order);
    return {
      value,
      text: formatReading(value),
      matches: matchesReference(value, input.measured, MATCH_TOLERANCE),
    };
  };
  return { ...input, registers, cloud: decode(input.deviceOrder).text, decode };
}

export const VARIANTS: readonly Variant[] = VARIANT_INPUTS.map(buildVariant);
export const LEARNING_VARIANTS: readonly Variant[] = VARIANTS.filter((v) => !v.holdout);
export const HOLDOUT_VARIANTS: readonly Variant[] = VARIANTS.filter((v) => v.holdout);

/** The first attempt uses version a; later attempts rotate through the other versions. */
export function variantForAttempt(attempt: number): Variant {
  const list = LEARNING_VARIANTS;
  const i = Math.max(0, attempt - 1) % list.length;
  return list[i] as Variant;
}

export function variantById(id: string): Variant | undefined {
  return VARIANTS.find((v) => v.id === id);
}

export { WORD_ORDERS };
