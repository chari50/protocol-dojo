import { RETRY_HOWS, RETRY_SCENES, type RetryHow, type RetryScene, retryRun } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_LINES,
  HOW_LABEL,
  predictLines,
  RETRY_DONE,
  RETRY_PREMISE,
  RETRY_PREMISE_LEAD,
  RETRY_PRODUCT,
  RETRY_VARIANTS,
  RETRY_WORDS,
  type RetryVariant,
  RUNS,
  retrySheetStage,
  retrySheetTouch,
  retryTouch,
  retryVars,
  runKey,
  runNote,
  runShort,
  SCENE_LABEL,
  SCENE_TEXT,
} from "./retry-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./units-6-3-7-4.css";

/**
 * Unit 6-3 「API が受け付けないときの送り直し」: two replies × three ways of sending again. Each
 * button is a sim_action `run` (scene, how); the button then shows the requests and where the
 * item ended (src/engine/retry.ts).
 */

type P = DrillProps<RetryVariant>;

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="hs-flow" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>
          <Icon name="schedule" />
          <span>{l}</span>
        </li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="rt-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="t7-rows t7-tight" aria-label="場面" data-testid="rt-check">
          {CHECK_LINES.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["GW-1 → API（AHU-1 の還気温度の1件）"]} testId="rt-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = retryTouch(s.actions);
  const run = (scene: RetryScene, how: RetryHow) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "run", scene, how } });
  return (
    <div class="wo-scene dr-pad rt-stage">
      {RETRY_SCENES.map((scene) => (
        <fieldset key={scene} class="rt-group" aria-label={SCENE_LABEL[scene]}>
          <legend>{SCENE_LABEL[scene]}</legend>
          <p class="rt-scene">{SCENE_TEXT[scene]}</p>
          <div class="rt-hows">
            {RETRY_HOWS.map((how) => {
              const k = runKey(scene, how);
              const on = t.done.includes(k);
              const now = t.last?.scene === scene && t.last.how === how;
              return (
                <button
                  key={k}
                  type="button"
                  class="rg-form rt-how"
                  aria-pressed={now}
                  data-run={k}
                  onClick={() => run(scene, how)}
                >
                  <span>{HOW_LABEL[how]}</span>
                  {on && <small data-testid={`rt-${k}`}>{runShort(retryRun(scene, how))}</small>}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <p class="pr-fb rt-fb" aria-live="polite" data-testid="rt-fb">
        {t.last ? runNote(t.last.scene, t.last.how) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = retryTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {RETRY_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">
        場面: <b>{RETRY_PREMISE_LEAD}</b>
        {RETRY_PREMISE}
      </p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {t.done.length} / {RUNS.length}
        </span>
      </div>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{RETRY_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{RETRY_PRODUCT}</span>
    </p>
  );
}

defineDrill<RetryVariant>({
  sim: "retry",
  variants: RETRY_VARIANTS,
  nextPreviewUnit: "6-4",
  vars: retryVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => retrySheetTouch(),
  sheetStage: retrySheetStage,
  touchGate: (s) =>
    retryTouch(s.actions).all
      ? { ok: true, hint: `${RUNS.length}つをためしました` }
      : { ok: false, hint: `${RUNS.length}つのボタンをためすと次へ進めます` },
});
