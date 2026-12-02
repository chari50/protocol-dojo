import { allOn, bitPatterns, toBinary, toHexBytes, toHexDigit } from "../../../engine";

/**
 * Unit 1-3 「ビット・バイト・16進数」. Two bytes of switches (16 bits). Only inputs are
 * written here: how many switches the 予想 turns on, and the values the learner is asked
 * to make. Every number shown (decimal, hex, all-on) comes from src/engine/bits.ts.
 */

export const BYTES = 2;
export const BITS = BYTES * 8;

export interface BitsVariantInput {
  id: string;
  holdout?: boolean;
  /** Switches the 予想 turns on. */
  n: number;
  /** Values to make in the 触る step, in order. */
  targets: readonly number[];
}

export const BITS_VARIANT_INPUTS: readonly BitsVariantInput[] = [
  { id: "1-3-a", n: 8, targets: [255, 256] },
  { id: "1-3-b", n: 4, targets: [15, 4096] },
  { id: "1-3-h", n: 16, targets: [240, 61440], holdout: true },
];

export interface BitsVariant extends BitsVariantInput {
  allOn: number;
  patterns: number;
  /** The targets as hex bytes ("00 FF"). */
  targetHex: readonly string[];
}

export const BITS_VARIANTS: readonly BitsVariant[] = BITS_VARIANT_INPUTS.map((v) => ({
  ...v,
  allOn: allOn(v.n),
  patterns: bitPatterns(v.n),
  targetHex: v.targets.map((t) => toHexBytes(t, BYTES)),
}));

/**
 * The 0–15 table of the 前提 page (decimal, 4-bit binary, one hex digit), as md table lines.
 * Two halves side by side (0–7 and 8–15) so it fits a phone without scrolling far.
 */
export function hexTable(): string {
  const cell = (n: number) => `${n} | ${toBinary(n, 4)} | ${toHexDigit(n)}`;
  const head = "| 10進数 | 2進数 | 16進数 | 10進数 | 2進数 | 16進数 |";
  const rows = Array.from({ length: 8 }, (_, i) => `| ${cell(i)} | ${cell(i + 8)} |`);
  return [head, "|---|---|---|---|---|---|", ...rows].join("\n");
}

export const bitsVars = (v: BitsVariant): Record<string, string> => ({
  n: String(v.n),
  all_on: String(v.allOn),
  patterns: String(v.patterns),
  hex_table: hexTable(),
});

const isValue = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= allOn(BITS);

export interface BitsProgress {
  value: number;
  /** How many targets were made, in order. */
  reached: number;
  done: boolean;
}

/** The switches' value and the targets reached, from the `bits` actions (read defensively). */
export function bitsProgress(
  actions: readonly Record<string, unknown>[],
  targets: readonly number[],
): BitsProgress {
  let value = 0;
  let reached = 0;
  for (const a of actions) {
    if (a.action !== "bits" || !isValue(a.value)) continue;
    value = a.value;
    if (reached < targets.length && value === targets[reached]) reached += 1;
  }
  return { value, reached, done: reached >= targets.length };
}
