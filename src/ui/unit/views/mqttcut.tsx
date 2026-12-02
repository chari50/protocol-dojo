import { CUT_POINTS, type CutPoint, DELIVERY_LEVELS, type DeliveryLevel } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_LINES,
  CUT_LABEL,
  MQTT_CUT_DONE,
  MQTT_CUT_PREMISE,
  MQTT_CUT_PRODUCT,
  MQTT_CUT_VARIANTS,
  MQTT_CUT_WORDS,
  type MqttCutVariant,
  mqttCutSheetStage,
  mqttCutSheetTouch,
  mqttCutTouch,
  mqttCutVars,
  predictLines,
  runLines,
  TASKS,
} from "./mqttcut-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-6-5-6-6.css";
import "./units-6-7-8-6.css";
import "./units-6-7-8-6-review";

/**
 * Unit 6-7 「切れた回線と MQTT の届け方」: pick the delivery level (sim_action `level`) and where the
 * line drops (sim_action `cut`), then cut and reconnect (sim_action `run`); how many times the app
 * got the value comes from src/engine/mqttcut.ts.
 */

type P = DrillProps<MqttCutVariant>;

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
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="qc-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="qc-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["GW-1 ─ 段階 0・1・2 ─ MQTT のサーバー ─ 保存アプリ"]} testId="qc-term" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const t = mqttCutTouch(s.actions);
  const now = () => mqttCutTouch(drillState(log.all(), unitId, MQTT_CUT_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const setLevel = (l: DeliveryLevel) => now().level !== l && act({ action: "level", level: l });
  const setCut = (c: CutPoint) => now().cut !== c && act({ action: "cut", cut: c });
  const lines = t.last ? runLines(t.last) : [];
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl sv-three" aria-label="段階">
        {DELIVERY_LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            class="rg-form"
            aria-pressed={t.level === l}
            onClick={() => setLevel(l)}
          >
            {l}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl mq-two" aria-label="切れる所">
        {CUT_POINTS.map((c) => (
          <button key={c} type="button" class="rg-form" aria-pressed={t.cut === c} onClick={() => setCut(c)}>
            {CUT_LABEL[c]}
          </button>
        ))}
      </fieldset>
      <div class="wo-pair mq-send">
        <button type="button" class="btn solid" onClick={() => act({ action: "run" })}>
          切って、つなぎ直す
        </button>
      </div>
      {t.last ? (
        <ul class="t7-rows t7-tight" data-testid="qc-result" aria-label="起きたこと">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p class="ob-state">段階と切れる所を選び、「切って、つなぎ直す」を押しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {lines.at(-1) ?? ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const t = mqttCutTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {MQTT_CUT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {MQTT_CUT_PREMISE}</p>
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
          <span>{MQTT_CUT_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{MQTT_CUT_PRODUCT}</span>
    </p>
  );
}

defineDrill<MqttCutVariant>({
  sim: "mqttcut",
  variants: MQTT_CUT_VARIANTS,
  nextPreviewUnit: "7-1",
  vars: mqttCutVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => mqttCutSheetTouch(),
  sheetStage: mqttCutSheetStage,
  touchGate: (s) =>
    mqttCutTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
