import type { ReturnTarget } from "../../core/progress/backtrack";
import { Icon } from "../parts/Icon";
import { href } from "../shell/router";
import { STEP_NAMES } from "./StepIndicator";
import "./backtrack.css";

/**
 * 「1-9 の確認に戻る」 (curriculum 0-3 段階2): shown on the unit the learner went back to.
 * Completing this unit opens the original unit at the same step; the link returns
 * there at any time. Nothing is counted or locked.
 */
export function ReturnBand({ target }: { target: ReturnTarget }) {
  const step = STEP_NAMES[target.step - 1];
  return (
    <div class="rb" data-testid="return-band">
      <p class="rb-text">
        {target.back_unit} を終えると、{target.unit_id} の{step}に戻ります。
      </p>
      <a class="btn rb-link" href={href.unit(target.unit_id)}>
        <Icon name="history" />
        {target.unit_id} の{step}に戻る
      </a>
    </div>
  );
}
