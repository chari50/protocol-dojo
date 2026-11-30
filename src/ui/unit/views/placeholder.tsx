import { SECTION_TITLES } from "../../../content";
import { registerUnitView, type UnitViewProps } from "../registry";

/** Layout sample: shows each section's text in the drawer and a labelled empty stage. */
function Stage({ step }: UnitViewProps) {
  return (
    <div class="placeholder" style={{ margin: "16px", minHeight: "128px" }}>
      ステージ（ここに設備の絵と制御盤が入ります）・いまは {step} ステップ目
    </div>
  );
}

function Step({ unit, step }: UnitViewProps) {
  const title = SECTION_TITLES[step - 1] ?? "問い";
  return (
    <div class="placeholder">
      <p>{unit.sections[title]}</p>
    </div>
  );
}

registerUnitView("placeholder", { Stage, Step });
