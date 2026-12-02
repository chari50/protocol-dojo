import { Icon } from "../../parts/Icon";
import {
  CHECK_LINES,
  CLEARED,
  CLOCK_DONE,
  CLOCK_PREMISE,
  CLOCK_PRODUCT,
  CLOCK_VARIANTS,
  CLOCK_WORDS,
  type ClockVariant,
  clockNote,
  clockSheetStage,
  clockSheetTouch,
  clockTouch,
  clockVars,
  FALLS,
  OFFSET_LABEL,
  OFFSETS,
  predictLines,
  rowsFor,
  TASKS,
} from "./clock-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-5-6-5-8.css";

/**
 * Unit 5-6 「2台のゲートウェイと時計のずれ」: shift GW-2's clock (sim_action `offset`) and watch the
 * DB, sorted by gateway_ts, interleave the two gateways' reads (src/engine/clock.ts).
 */

type P = DrillProps<ClockVariant>;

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
        <Lines lines={predictLines(s.variant)} testId="ck-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="ck-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["GW-1・GW-2 ─ LAN ─ クラウド"]} testId="ck-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = clockTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const rows = rowsFor(t.off);
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl ck-five" aria-label="GW-2 の時計">
        {OFFSETS.map((o) => (
          <button
            key={o}
            type="button"
            class="rg-form"
            aria-pressed={t.off === o}
            onClick={() => t.off !== o && send({ action: "offset", off: o })}
          >
            {OFFSET_LABEL(o)}
          </button>
        ))}
      </fieldset>
      <table class="st-table ck-table" data-testid="ck-table">
        <caption class="vh">DB の並び（gateway_ts の順）</caption>
        <thead>
          <tr>
            <th scope="col">gateway_ts</th>
            <th scope="col">点</th>
            <th scope="col">value</th>
            <th scope="col">received_ts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`${r.gw}-${r.realMin}`}
              data-gw={r.gw}
              class={
                [CLEARED, FALLS].some((k) => k.gw === r.gw && k.realMin === r.realMin) ? "ck-key" : undefined
              }
            >
              <td>{r.stamp}</td>
              <td>{r.point}</td>
              <td>{r.value}</td>
              <td>{r.received}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="ck-fb">
        {clockNote(t.off)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = clockTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {CLOCK_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {CLOCK_PREMISE}</p>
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
          <span>{CLOCK_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{CLOCK_PRODUCT}</span>
    </p>
  );
}

defineDrill<ClockVariant>({
  sim: "clock",
  variants: CLOCK_VARIANTS,
  nextPreviewUnit: "5-7",
  vars: clockVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => clockSheetTouch(),
  sheetStage: clockSheetStage,
  touchGate: (s) =>
    clockTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
