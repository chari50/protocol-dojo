import type { LineCut } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_LINES,
  CUT_FROM,
  CUT_LABEL,
  fmtC,
  PANEL,
  predictLines,
  runFor,
  STALE_DONE,
  STALE_PREMISE,
  STALE_PRODUCT,
  STALE_VARIANTS,
  STALE_WORDS,
  STUCK_LABEL,
  STUCK_S,
  type StaleVariant,
  staleNote,
  staleSheetStage,
  staleSheetTouch,
  staleTouch,
  staleVars,
  TASKS,
  timeOf,
} from "./stale-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";

/**
 * Unit 5-4 「切れた場所と届く1件」: cut the LAN to the panel or the line behind it, with or without
 * stuck_after_s (sim_action `cut` / `stuck`); the items sent follow from src/engine/valuecheck.ts.
 */

type P = DrillProps<StaleVariant>;

const CUT_KEYS: readonly LineCut[] = ["none", "gw", "behind"];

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
        <Lines lines={predictLines(s.variant)} testId="st-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="st-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={[`${PANEL.name}（3階の室温）`]} testId="st-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = staleTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const run = runFor(t.cut, t.stuck);
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl" aria-label="切る所">
        {CUT_KEYS.map((c) => (
          <button
            key={c}
            type="button"
            class="rg-form"
            aria-pressed={t.cut === c}
            onClick={() => t.cut !== c && send({ action: "cut", cut: c })}
          >
            {CUT_LABEL[c]}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl st-two" aria-label="同じ値の検査">
        {[null, STUCK_S].map((v) => (
          <button
            key={String(v)}
            type="button"
            class="rg-form"
            aria-pressed={t.stuck === v}
            onClick={() => t.stuck !== v && send({ action: "stuck", on: v !== null })}
          >
            {STUCK_LABEL(v)}
          </button>
        ))}
      </fieldset>
      <table class="st-table" data-testid="st-table">
        <caption class="vh">クラウドに届いた1件ずつ</caption>
        <thead>
          <tr>
            <th scope="col">gateway_ts</th>
            <th scope="col">value</th>
            <th scope="col">quality</th>
          </tr>
        </thead>
        <tbody>
          {run.map((r, i) => (
            <tr key={timeOf(i)} class={i === CUT_FROM ? "st-cut" : undefined} data-q={r.quality}>
              <td>{timeOf(i)}</td>
              <td>{r.value === null ? "null" : fmtC(r.value)}</td>
              <td>{r.quality}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="st-fb">
        {staleNote(t.cut, t.stuck)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = staleTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {STALE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {STALE_PREMISE}</p>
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
          <span>{STALE_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{STALE_PRODUCT}</span>
    </p>
  );
}

defineDrill<StaleVariant>({
  sim: "stale",
  variants: STALE_VARIANTS,
  nextPreviewUnit: "5-5",
  vars: staleVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => staleSheetTouch(),
  sheetStage: staleSheetStage,
  touchGate: (s) =>
    staleTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
