import { SEND_METHODS, type SendMethod } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_LINES,
  ITEM_CAPTION,
  ITEM_JSON,
  MQTT_DONE,
  MQTT_PREMISE,
  MQTT_PRODUCT,
  MQTT_VARIANTS,
  MQTT_WORDS,
  type MqttVariant,
  mqttSheetStage,
  mqttSheetTouch,
  mqttTouch,
  mqttVars,
  predictLines,
  sentLines,
  TASKS,
} from "./mqtt-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-6-5-6-6.css";

/**
 * Unit 6-6 「HTTPS か MQTT か」: pick the way of sending (sim_action `method`) and whether the
 * screen app subscribes (sim_action `sub`), then send once (sim_action `send`); who got the item
 * comes from src/engine/mqtt.ts.
 */

type P = DrillProps<MqttVariant>;

const METHOD_LABEL: Readonly<Record<SendMethod, string>> = { https: "HTTPS", mqtt: "MQTT" };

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
        <Lines lines={predictLines(s.variant)} testId="mq-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="mq-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["GW-1 ─ MQTT のサーバー ─ 購読しているアプリ"]} testId="mq-term" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const t = mqttTouch(s.actions);
  const now = () => mqttTouch(drillState(log.all(), unitId, MQTT_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const setMethod = (m: SendMethod) => now().method !== m && act({ action: "method", method: m });
  const setSub = (on: boolean) => now().sub !== on && act({ action: "sub", on });
  return (
    <div class="wo-scene dr-pad st-stage">
      <figure class="wo-json dr-json hs-req" data-testid="mq-item">
        <figcaption class="cap">{ITEM_CAPTION}</figcaption>
        {ITEM_JSON}
      </figure>
      <fieldset class="ob-ctl mq-two" aria-label="送り方">
        {SEND_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            class="rg-form"
            aria-pressed={t.method === m}
            onClick={() => setMethod(m)}
          >
            {METHOD_LABEL[m]}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl mq-two" aria-label="画面アプリ">
        <button type="button" class="rg-form" aria-pressed={!t.sub} onClick={() => setSub(false)}>
          購読しない
        </button>
        <button type="button" class="rg-form" aria-pressed={t.sub} onClick={() => setSub(true)}>
          AHU-1 のトピックを購読
        </button>
      </fieldset>
      <div class="wo-pair mq-send">
        <button type="button" class="btn solid" onClick={() => act({ action: "send" })}>
          1回送る
        </button>
      </div>
      {t.last ? (
        <ul class="t7-rows t7-tight" data-testid="mq-result" aria-label="送った結果">
          {sentLines(t.last).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p class="ob-state">送り方を選び、「1回送る」を押しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {t.last ? (sentLines(t.last)[2] ?? "") : ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const t = mqttTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {MQTT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {MQTT_PREMISE}</p>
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
          <span>{MQTT_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{MQTT_PRODUCT}</span>
    </p>
  );
}

defineDrill<MqttVariant>({
  sim: "mqtt",
  variants: MQTT_VARIANTS,
  nextPreviewUnit: "6-7",
  vars: mqttVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => mqttSheetTouch(),
  sheetStage: mqttSheetStage,
  touchGate: (s) =>
    mqttTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
