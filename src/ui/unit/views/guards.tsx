import { GUARDS } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_LINES,
  GUARD_DONE,
  GUARD_LABEL,
  GUARD_PREMISE,
  GUARD_PRODUCT,
  GUARD_WORDS,
  GUARDS_VARIANTS,
  type GuardsVariant,
  guardsNote,
  guardsSheetStage,
  guardsSheetTouch,
  guardsTouch,
  guardsVars,
  OUTCOME_TEXT,
  outcomeOf,
  predictLines,
  TASKS,
  TOUCH_ATTEMPTS,
} from "./guards-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-8-4-8-5.css";

/**
 * Unit 8-4 「書き込みを止める3つの守り」: take the gateway, network and server guards off one
 * at a time (sim_action `guard`) and see where five exchanges stop (src/engine/guards.ts).
 */

type P = DrillProps<GuardsVariant>;

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="t7-rows t7-tight" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="gd-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="gd-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["ゲートウェイ → ネットワーク → 相手の機器"]} testId="gd-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = guardsTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl" aria-label="守り（押すと外す・戻す）">
        {GUARDS.map((k) => (
          <button
            key={k}
            type="button"
            class="rg-form"
            aria-pressed={t.guards[k]}
            onClick={() => send({ action: "guard", guard: k, on: !t.guards[k] })}
          >
            {GUARD_LABEL[k]}
            <span class="vh">{t.guards[k] ? "の守りあり" : "の守りを外した"}</span>
          </button>
        ))}
      </fieldset>
      <ul class="g8-list" data-testid="gd-list" aria-label="やりとりと、止まる場所">
        {TOUCH_ATTEMPTS.map((a) => {
          const o = outcomeOf(a, t.guards);
          return (
            <li key={a.id} data-outcome={o}>
              <span>{a.label}</span>
              <b>{OUTCOME_TEXT[o]}</b>
            </li>
          );
        })}
      </ul>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="gd-fb">
        {guardsNote(t.guards)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = guardsTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {GUARD_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {GUARD_PREMISE}</p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {t.done.length} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((task) => {
          const on = (t.done as readonly string[]).includes(task.id);
          return (
            <li key={task.id} class={on ? "ok" : ""} data-task={task.id}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{task.title}</b>
              </span>
            </li>
          );
        })}
      </ol>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{GUARD_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{GUARD_PRODUCT}</span>
    </p>
  );
}

defineDrill<GuardsVariant>({
  sim: "guards",
  variants: GUARDS_VARIANTS,
  nextPreviewUnit: "8-5",
  vars: guardsVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => guardsSheetTouch(),
  sheetStage: guardsSheetStage,
  touchGate: (s) =>
    guardsTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
