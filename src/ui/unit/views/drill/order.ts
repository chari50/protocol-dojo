import { mulberry32 } from "../../../../engine/rng";

/**
 * Display order of the 確認 statements. The statements are written in a file order that
 * authors tend to repeat (the wrong one second, with a 「〜ので、」 reason), so the screen
 * shows them in a shuffled order instead. The shuffle is deterministic: the same unit
 * and version always give the same order (a reload or a review shows the same screen).
 *
 * Only the display moves. Every recorded answer keeps the FILE index
 * (`statement-<i>`, `choice_index`), so events, choice_concepts and the question sheet
 * are unaffected. The whole answers (「誤りはない」「この情報では決められない」) are not
 * statements and stay last, below the AI answer.
 */

/** FNV-1a: a 32-bit seed from a string. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * File indexes 0..n-1 in display order: a Fisher–Yates shuffle seeded by
 * `${unitId}/${variantId}`. Returns a permutation of 0..n-1.
 */
export function statementOrder(n: number, unitId: string, variantId: string): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  const rnd = mulberry32(seedOf(`${unitId}/${variantId}`));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  return order;
}
