import type { NoticeForm } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_FACTS,
  FORM_LABEL,
  FORMS,
  INFORM_DONE,
  INFORM_PRODUCT,
  INFORM_VARIANTS,
  INFORM_WORDS,
  type InformVariant,
  informSheetStage,
  informSheetTouch,
  informSim,
  informVars,
  LOSE_LABEL,
  LOSES,
  type LoseKey,
  predictFacts,
  runLines,
  runNote,
  TASKS,
  UPS1,
} from "./inform-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-2-7-2-8.css";

/**
 * Unit 2-7: the learner picks the form of the notification (sim_action `form`) and what is lost
 * on the way (`lose`); the sends and answers come from src/engine/inform.ts.
 */

type P = DrillProps<InformVariant>;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="nt-facts" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <ul class="t7-rows t7-tight">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  return (
    <div class="wo-scene dr-pad hs-scene">
      {step === 1 ? (
        <Facts caption="場面" facts={predictFacts(s.variant)} testId="nt-predict" />
      ) : (
        <Facts caption="質問の場面" facts={CHECK_FACTS} testId={step === 3 ? "nt-check" : "nt-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const sim = informSim(s.actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad nt-stage">
      <p class="ob-premise">
        {UPS1.name}（{UPS1.host}）が、0秒に受け手へ通知を送ります。
      </p>
      <fieldset class="ob-ctl nt-two" aria-label="通知の形">
        {FORMS.map((f: NoticeForm) => (
          <button
            key={f}
            type="button"
            class="rg-form"
            aria-pressed={sim.form === f}
            onClick={() => sim.form !== f && act({ action: "form", to: f })}
          >
            {FORM_LABEL[f]}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl nt-two" aria-label="途中で消えるもの">
        {LOSES.map((l: LoseKey) => (
          <button
            key={l}
            type="button"
            class="rg-form"
            aria-pressed={sim.lose === l}
            onClick={() => sim.lose !== l && act({ action: "lose", to: l })}
          >
            {LOSE_LABEL[l]}
          </button>
        ))}
      </fieldset>
      {sim.form && sim.lose ? (
        <>
          <ul class="t7-rows t7-tight nt-run" aria-label="送ったものと結果" data-testid="nt-run">
            {runLines(sim.form, sim.lose).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p class="pr-fb nt-fb" aria-live="polite" data-testid="nt-fb">
            {runNote(sim.form, sim.lose)}
          </p>
        </>
      ) : (
        <p class="pr-fb nt-fb" aria-live="polite" data-testid="nt-fb">
          通知の形と、途中で消えるものを選びましょう。
        </p>
      )}
    </div>
  );
}

function Touch({ s }: P) {
  const sim = informSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {INFORM_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {n} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((t) => {
          const on = sim.tasks[t.key];
          return (
            <li key={t.key} class={on ? "ok" : ""} data-task={t.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{t.label}</b>
                <span class="tx">{on ? t.doneText : "上の画面でためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done && (
        <p class="pr-done" data-testid="nt-done">
          <Icon name="check_circle-fill" />
          <span>{INFORM_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: the product receives no notification. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{INFORM_PRODUCT}</span>
    </p>
  );
}

defineDrill<InformVariant>({
  sim: "inform",
  variants: INFORM_VARIANTS,
  nextPreviewUnit: "2-8",
  vars: informVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => informSheetTouch(),
  sheetStage: informSheetStage,
  touchGate: (s) =>
    informSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
