import { checkQuestion, registerReviewQuestion } from "../../review/questions";
import { CHECK_LINES } from "./semtags-variants";

/**
 * 7-7's 確認 is decided by the figure above it (D館's list describes 空調3.RA-T as 室温), not by
 * the question text (L-398). The review card asks the same 確認 again, so it carries the figure's
 * lines as facts; without them the question could not be decided.
 */
registerReviewQuestion("semtags", (unit, item) => {
  const q = checkQuestion(unit, item);
  return q ? { ...q, facts: [...CHECK_LINES] } : null;
});
