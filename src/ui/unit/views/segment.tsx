import { reaches } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_LINES,
  predictLines,
  RESULT_TEXT,
  SEGMENT_DONE,
  SEGMENT_PREMISE,
  SEGMENT_PRODUCT,
  SEGMENT_VARIANTS,
  SEGMENT_WORDS,
  type SegmentVariant,
  segmentNote,
  segmentSheetStage,
  segmentSheetTouch,
  segmentTouch,
  segmentVars,
  TASKS,
  TOUCH_FLOWS,
  TOUCH_RULES,
  touchResult,
} from "./segment-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-8-4-8-5.css";

/**
 * Unit 8-5 「ネットワークの分け方」: add and remove the firewall's pass rules (sim_action `rule`)
 * and see which of seven connections get through (src/engine/segment.ts).
 */

type P = DrillProps<SegmentVariant>;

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
        <Lines lines={predictLines(s.variant)} testId="sg-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="sg-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["設備のネット ─ ファイアウォール ─ 事務のネット・インターネット"]} testId="sg-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = segmentTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl g8-two" aria-label="規則の行（押すと足す・外す）">
        {TOUCH_RULES.map((r) => {
          const on = t.on.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              class="rg-form"
              aria-pressed={on}
              onClick={() => send({ action: "rule", rule: r.id, on: !on })}
            >
              {r.short}
              <span class="vh">{on ? "の行を足した" : "の行はない"}</span>
            </button>
          );
        })}
      </fieldset>
      <ul class="g8-list" data-testid="sg-list" aria-label="通信と、届くか">
        {TOUCH_FLOWS.map((f) => {
          const r = touchResult(f.id, t.on);
          return (
            <li key={f.id} data-outcome={reaches(r) ? "reach" : "denied"}>
              <span>{f.label}</span>
              <b>{RESULT_TEXT[r]}</b>
            </li>
          );
        })}
      </ul>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="sg-fb">
        {segmentNote(t.on)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = segmentTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SEGMENT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {SEGMENT_PREMISE}</p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {t.done.length} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((task) => {
          const on = t.done.includes(task.id);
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
          <span>{SEGMENT_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{SEGMENT_PRODUCT}</span>
    </p>
  );
}

defineDrill<SegmentVariant>({
  sim: "segment",
  variants: SEGMENT_VARIANTS,
  nextPreviewUnit: "8-6",
  vars: segmentVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => segmentSheetTouch(),
  sheetStage: segmentSheetStage,
  touchGate: (s) =>
    segmentTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
