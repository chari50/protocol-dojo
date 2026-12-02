import { checkQuestion, registerReviewQuestion } from "../../review/questions";
import { CHECK_CAPTION, CHECK_FACTS } from "./audit-variants";

/**
 * Spaced review and the 30-second review ask the 確認 of 8-7 (audit) again. checkQuestion
 * copies only the 確認 text and choices, so PM-4's document (the figure above the 確認: 力率
 * ×0.01 and the rest), which the options are judged against, is given back as facts. Without
 * it the answer could not be decided and 「この情報では決められない」 would be marked wrong.
 * Same shape as 6-7・8-6 (units-6-7-8-6-review.ts).
 */
export const AUDIT_REVIEW_FACTS: readonly string[] = [CHECK_CAPTION, ...CHECK_FACTS];

registerReviewQuestion("audit", (unit, item) => {
  const q = checkQuestion(unit, item);
  return q ? { ...q, facts: [...AUDIT_REVIEW_FACTS] } : null;
});
