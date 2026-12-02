import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  AHU_VALUE,
  BIT_NAME,
  CHECK_LINES,
  DEVICE_LABEL,
  predictLines,
  ROWS,
  rowQuality,
  STATUS_DONE,
  STATUS_PREMISE,
  STATUS_PRODUCT,
  STATUS_VARIANTS,
  STATUS_WORDS,
  type StatusVariant,
  sentNow,
  statusNote,
  statusSheetStage,
  statusSheetTouch,
  statusTouch,
  statusVars,
  TASK_ROWS,
  TOUCH_BITS,
  UA_LABEL,
} from "./statusmap-variants";
import "./statusmap-review";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-5-6-5-8.css";

/**
 * Unit 5-8 「機器が知らせる状態と quality」: switch AHU-1's state bits (sim_action `bit`) or R-1's
 * StatusCode (`ua`), see the item sent, and fill the state → quality table (src/engine/statusmap.ts).
 */

type P = DrillProps<StatusVariant>;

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
        <Lines lines={predictLines(s.variant)} testId="sm-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="sm-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={[`AHU-1（BACnet）の還気温度 ${AHU_VALUE.toFixed(1)}℃`]} testId="sm-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = statusTouch(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const out = sentNow(t.device, t.bits, t.ua);
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl st-two" aria-label="機器">
        {(["bac", "ua"] as const).map((d) => (
          <button
            key={d}
            type="button"
            class="rg-form"
            aria-pressed={t.device === d}
            onClick={() => t.device !== d && send({ action: "device", device: d })}
          >
            {DEVICE_LABEL[d]}
          </button>
        ))}
      </fieldset>
      {t.device === "bac" ? (
        <>
          <fieldset class="ob-ctl sm-bits" aria-label="AHU-1 のビット">
            {TOUCH_BITS.map((b) => {
              const on = t.bits.includes(b);
              return (
                <button
                  key={b}
                  type="button"
                  class="rg-form"
                  aria-pressed={on}
                  onClick={() => send({ action: "bit", bit: b, on: !on })}
                >
                  {BIT_NAME[b]} {on ? 1 : 0}
                </button>
              );
            })}
          </fieldset>
          <p class="sm-fixed">{BIT_NAME.out_of_service} 0</p>
        </>
      ) : (
        <fieldset class="ob-ctl sm-ua" aria-label="R-1 の StatusCode">
          {(["good", "uncertain", "bad"] as const).map((c) => (
            <button
              key={c}
              type="button"
              class="rg-form"
              aria-pressed={t.ua === c}
              onClick={() => t.ua !== c && send({ action: "ua", cls: c })}
            >
              {UA_LABEL[c]}
            </button>
          ))}
        </fieldset>
      )}
      <p class="sm-out" data-testid="sm-out">
        送る1件: value {out.value === null ? "null" : out.value.toFixed(1)}　quality <b>{out.quality}</b>
      </p>
      <p class="pr-fb st-fb" aria-live="polite" data-testid="sm-fb">
        {statusNote(t.device, t.bits, t.ua)}
      </p>
      <table class="st-table sm-table" data-testid="sm-table">
        <caption class="vh">状態ごとに送る quality</caption>
        <thead>
          <tr>
            <th scope="col">状態</th>
            <th scope="col">quality</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => {
            const seen = r.seed || t.seen.includes(r.id);
            return (
              <tr key={r.id} data-seen={String(seen)}>
                <td>{r.label}</td>
                <td>{seen ? rowQuality(r.id) : "？"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Touch({ s }: P) {
  const t = statusTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {STATUS_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {STATUS_PREMISE}</p>
      <div class="wo-tried-h">
        <span>表の「？」を埋める</span>
        <span data-testid="task-count">
          {t.seen.length} / {TASK_ROWS.length}
        </span>
      </div>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{STATUS_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{STATUS_PRODUCT}</span>
    </p>
  );
}

defineDrill<StatusVariant>({
  sim: "statusmap",
  variants: STATUS_VARIANTS,
  nextPreviewUnit: "6-1",
  vars: statusVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => statusSheetTouch(),
  sheetStage: statusSheetStage,
  touchGate: (s) =>
    statusTouch(s.actions).all
      ? { ok: true, hint: `${TASK_ROWS.length}行を埋めました` }
      : { ok: false, hint: `表の「？」の${TASK_ROWS.length}行を埋めると次へ進めます` },
});
