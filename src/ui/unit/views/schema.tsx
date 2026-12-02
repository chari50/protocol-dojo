import { BUMPS, type Bump } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  BUMP_LABEL,
  CHANGE_LABEL,
  CHECK_LINES,
  ITEM_CAPTION,
  predictLines,
  receiverNote,
  SCHEMA_DONE,
  SCHEMA_PREMISE,
  SCHEMA_PRODUCT,
  SCHEMA_VARIANTS,
  SCHEMA_WORDS,
  type SchemaVariant,
  schemaSheetStage,
  schemaSheetTouch,
  schemaTouch,
  schemaVars,
  TASKS,
  TOUCH_CHANGES,
  type TouchChange,
  taskTitle,
  touchItem,
} from "./schema-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-6-5-6-6.css";

/**
 * Unit 6-5 「送る形を変えるとき」: pick what the update changes (sim_action `change`) and the new
 * schema_version (sim_action `bump`), and read what the receiver built for 1.0 does with the item
 * (src/engine/schema.ts).
 */

type P = DrillProps<SchemaVariant>;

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
        <Lines lines={predictLines(s.variant)} testId="sv-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="sv-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["ゲートウェイ ─ 送る1件（schema_version つき）─ クラウドの受け手"]} testId="sv-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = schemaTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const setChange = (c: TouchChange) => t.change !== c && send({ action: "change", change: c });
  const setBump = (b: Bump) => t.bump !== b && send({ action: "bump", bump: b });
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl sv-two" aria-label="変えること">
        {TOUCH_CHANGES.map((c) => (
          <button
            key={c}
            type="button"
            class="rg-form"
            aria-pressed={t.change === c}
            onClick={() => setChange(c)}
          >
            {CHANGE_LABEL[c]}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl sv-three" aria-label="版">
        {BUMPS.map((b) => (
          <button
            key={b}
            type="button"
            class="rg-form"
            aria-pressed={t.bump === b}
            onClick={() => setBump(b)}
          >
            {BUMP_LABEL(b)}
          </button>
        ))}
      </fieldset>
      <figure class="wo-json dr-json sv-json" data-testid="sv-item">
        <figcaption class="cap">{ITEM_CAPTION}</figcaption>
        {touchItem(t.change, t.bump)}
      </figure>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="sv-fb">
        {receiverNote(t.change, t.bump)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = schemaTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SCHEMA_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {SCHEMA_PREMISE}</p>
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
                <b>{taskTitle(task)}</b>
              </span>
            </li>
          );
        })}
      </ol>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{SCHEMA_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{SCHEMA_PRODUCT}</span>
    </p>
  );
}

defineDrill<SchemaVariant>({
  sim: "schema",
  variants: SCHEMA_VARIANTS,
  nextPreviewUnit: "6-6",
  vars: schemaVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => schemaSheetTouch(),
  sheetStage: schemaSheetStage,
  touchGate: (s) =>
    schemaTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
