import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  ADDRESS,
  AHU,
  bitLine,
  bitsOf,
  CHECK_FACTS,
  predictFacts,
  READINGS,
  readingRows,
  SCALE,
  SIGNED_DONE,
  SIGNED_VARIANTS,
  SIGNED_WORDS,
  type SignedVariant,
  signedFeedback,
  signedProgress,
  signedSheetStage,
  signedSheetTouch,
  signedVars,
  TASKS,
  TYPES,
} from "./signed-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";

/**
 * Unit 4-6 「符号付きと符号なし」: the learner picks data_type (sim_action `type`) and which
 * reading to open (`row`); values and bits come from src/engine/signed.ts.
 */

type P = DrillProps<SignedVariant>;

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
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad sl-scene">
      {step === 1 ? (
        <Facts caption="読む点" facts={predictFacts(s.variant)} testId="sg-predict" />
      ) : (
        <Facts caption="質問のレジスタ表" facts={CHECK_FACTS} testId={step === 3 ? "sg-check" : "sg-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = signedProgress(s.actions);
  const now = () => signedProgress(drillState(log.all(), unitId, SIGNED_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const turn = (d: number) => {
    const n = READINGS.length;
    act({ action: "row", to: (now().row + d + n) % n });
  };
  const x = READINGS[prog.row] ?? READINGS[0];
  const type = prog.type;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line" data-testid="sg-scene">
        <figcaption class="cap">
          {AHU.name}（{AHU.host}:{AHU.port}）の外気温度
        </figcaption>
        <p class="t4-tol">
          保持レジスタ {ADDRESS}。レジスタ表では int16・×{SCALE}
        </p>
      </figure>
      <fieldset class="fx-orders fx-two">
        <legend>data_type</legend>
        {TYPES.map((t) => (
          <button
            key={t}
            type="button"
            class={`btn ${type === t ? "solid" : ""}`}
            aria-pressed={type === t}
            onClick={() => act({ action: "type", to: t })}
          >
            {t}
          </button>
        ))}
      </fieldset>
      {type && (
        <figure class="ts-times sl-rows" data-testid="sg-table">
          <figcaption class="cap">
            冬の朝の5回分（{type} で読み、×{SCALE}）
          </figcaption>
          <dl>
            {readingRows(type).map(([t, r, v], i) => (
              <div key={t} class={i === prog.row ? "hot" : ""}>
                <dt>
                  {t}（{r}）
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </figure>
      )}
      <div class="sl-ctl">
        <Knob
          label="開く回"
          prevLabel="前の回を開く"
          nextLabel="次の回を開く"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="sg-row">
            {x?.time}
          </span>
        </Knob>
      </div>
      {type && x && (
        <>
          <p class="fx-bits" data-testid="sg-bits">
            {bitsOf(x.register).map((g, i) => (
              <span key={i === 0 ? "top" : "rest"} class={i === 0 ? "on" : ""}>
                <span class="vh">{i === 0 ? "最上位のビット" : "残りの15ビット"} </span>
                {g}
              </span>
            ))}
          </p>
          <p class="t4-tol" data-testid="sg-line">
            {bitLine(x.register, type)}
          </p>
        </>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="sg-fb">
        {type ? signedFeedback(type, prog.row) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = signedProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {SIGNED_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="sg-done">
          <Icon name="check_circle-fill" />
          <span>{SIGNED_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<SignedVariant>({
  sim: "signed",
  variants: SIGNED_VARIANTS,
  nextPreviewUnit: "4-7",
  vars: signedVars,
  Stage,
  Touch,
  sheetTouch: signedSheetTouch,
  sheetStage: signedSheetStage,
  touchGate: (s) =>
    signedProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
