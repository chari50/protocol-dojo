import { checkQuestion, registerReviewQuestion } from "../../review/questions";
import { CHECK_LINES } from "./statusmap-variants";

/**
 * Spaced review and the 30-second review ask the 確認 of 5-8 (statusmap) again. checkQuestion
 * copies only the 確認 text and choices; the question text names AHU-1's Out_Of_Service and the
 * range, but one option is about R-1's 冷水出口温度, and that R-1 is read over OPC UA by the same
 * gateway (with its default settings) is only in the figure above the 確認. The figure's lines
 * come back as facts, as for 6-7・8-6・7-7・8-7 (L-406).
 */
registerReviewQuestion("statusmap", (unit, item) => {
  const q = checkQuestion(unit, item);
  return q ? { ...q, facts: [...CHECK_LINES] } : null;
});
