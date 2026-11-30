import { hex8, registerBytes } from "../../../engine";
import { registerReviewQuestion } from "../../review/questions";
import { HOLDOUT_VARIANTS, VARIANTS, type Variant, variantById, WORD_ORDERS } from "./wordorder-variants";

/** Two registers as "41 BC | 00 00" (2 bytes at a time, so they are not misread). */
function registersText(v: Variant): string {
  const b = registerBytes(v.registers);
  return `${hex8(b.A)} ${hex8(b.B)} | ${hex8(b.C)} ${hex8(b.D)}`;
}

/**
 * The first review_q id of a word-order unit asks for the order that matches the
 * hand-held thermometer, on another version of the registers (the holdout from the
 * 7-day review on). Every decoded value comes from src/engine/wordorder.ts. Other ids
 * are left to the unit's 確認 question.
 */
registerReviewQuestion("wordorder", (unit, item) => {
  if (item.q !== unit.review_q[0]) return null;
  const v =
    (item.variant_id ? variantById(item.variant_id) : undefined) ?? HOLDOUT_VARIANTS[0] ?? VARIANTS[0];
  if (!v) return null;
  const right = v.decode(v.deviceOrder);
  return {
    prompt: "現場の温度計と合う並べ方はどれでしょう？",
    facts: [`制御盤のレジスタ：${registersText(v)}`, `現場の携帯温度計：${v.measured}℃`],
    choices: WORD_ORDERS.map((o) => ({
      text: `${o} で読む → ${v.decode(o).text}℃`,
      correct: o === v.deviceOrder,
    })),
    explain: `${v.deviceOrder} で読むと ${right.text}℃ になり、現場の ${v.measured}℃ と合います。並べ方は機器ごとに違うので、既知の値と照合して決めます。`,
    hint: "4つの値のうち、現場の温度計の値に近いものを探しましょう。",
  };
});
