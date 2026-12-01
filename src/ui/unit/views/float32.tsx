import { formatReading, hex16, WORD_ORDERS } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  ADDRESS,
  AHU,
  bitGroups,
  CHECK_FACTS,
  FLOAT32_DONE,
  FLOAT32_VARIANTS,
  FLOAT32_WORDS,
  type Float32Variant,
  float32Progress,
  float32SheetStage,
  float32SheetTouch,
  float32Vars,
  METER,
  orderFeedback,
  orderRows,
  predictFacts,
  REGISTERS,
  readAs,
  TASKS,
  TOLERANCE,
} from "./float32-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";

/**
 * Unit 4-5 「float32 の中の3つの部分」: the learner picks one of the four orders (sim_action
 * `order`); the value, the bytes and the float32's parts come from src/engine.
 */

type P = DrillProps<Float32Variant>;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <ul class="t4-rows bk-facts">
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
    <div class="wo-scene dr-pad sl-scene">
      {step === 1 ? (
        <Facts caption="機器のレジスタ" facts={predictFacts(s.variant)} testId="fx-predict" />
      ) : (
        <Facts caption="質問の電力量計" facts={CHECK_FACTS} testId={step === 3 ? "fx-check" : "fx-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const prog = float32Progress(s.actions);
  const last = prog.last;
  const pick = (order: string) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "order", order } });
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line" data-testid="fx-scene">
        <figcaption class="cap">
          {AHU.name}（{AHU.host}:{AHU.port}）の給気温度
        </figcaption>
        <p class="sl-hop">
          <span>
            保持レジスタ {ADDRESS}・{ADDRESS + 1}
          </span>
          <span class="arw">
            {hex16(REGISTERS[0])} {hex16(REGISTERS[1])}
          </span>
        </p>
        <p class="t4-tol">
          ゲートウェイの画面: {formatReading(readAs("ABCD").value)}℃。携帯温度計: {METER}℃（±{TOLERANCE}℃
          で合うとみなす）
        </p>
      </figure>
      <fieldset class="fx-orders">
        <legend>並べ方</legend>
        {WORD_ORDERS.map((o) => (
          <button
            key={o}
            type="button"
            class={`btn ${prog.order === o ? "solid" : ""}`}
            aria-pressed={prog.order === o}
            onClick={() => pick(o)}
          >
            {o}
          </button>
        ))}
      </fieldset>
      {last && (
        <>
          <p class="fx-bits" data-testid="fx-bits">
            {bitGroups(last.parts).map((g, i) => (
              <span key={["sign", "exp", "frac"][i]} class={i === 1 ? "on" : ""}>
                <span class="vh">{["符号", "指数", "残り"][i]} </span>
                {g}
              </span>
            ))}
          </p>
          <figure class="ts-times sl-rows" data-testid="fx-result">
            <figcaption class="cap">{last.order} でつないだ結果</figcaption>
            <dl>
              {orderRows(last).map(([a, b]) => (
                <div key={a} class={last.agrees ? "" : "hot"}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
          </figure>
        </>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="fx-fb">
        {last ? orderFeedback(last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = float32Progress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {FLOAT32_WORDS.map(([dt, dd]) => (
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
          const on = prog.tasks[t.key];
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
      {prog.done && (
        <p class="pr-done qv-done" data-testid="fx-done">
          <Icon name="check_circle-fill" />
          <span>{FLOAT32_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<Float32Variant>({
  sim: "float32",
  variants: FLOAT32_VARIANTS,
  nextPreviewUnit: "4-6",
  vars: float32Vars,
  Stage,
  Touch,
  sheetTouch: float32SheetTouch,
  sheetStage: float32SheetStage,
  touchGate: (s) =>
    float32Progress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
