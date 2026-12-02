import { OPC_MIN_SAMPLING_MS, revisedSampling } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob as KnobCtl } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_FACTS,
  cycleOf,
  KNOB_LABEL,
  KNOB_STEPS,
  KNOBS,
  type Knob,
  knobText,
  OPC_DONE,
  OPC_VARIANTS,
  OPC_WORDS,
  type OpcVariant,
  opcSheetStage,
  opcSheetTouch,
  opcSim,
  opcVars,
  predictLines,
  premiseOf,
  TASKS,
  taskText,
} from "./opcsub-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./units-2-9-3-9.css";

/**
 * Unit 2-9 「OPC UA の通知に入る値の数」: the learner turns the sampling interval asked for, the
 * queue size and the publishing interval (sim_action `set`) and sees which samples of the first
 * publishing interval reach the client. Counts come from src/engine/opcsub.ts.
 */

type P = DrillProps<OpcVariant>;

function Lines({ lines, cap, testId }: { lines: readonly string[]; cap: string; testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{cap}</figcaption>
      <ul class="t4-rows">
        {lines.map((l) => (
          <li key={l}>{l}</li>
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
        <Lines lines={predictLines(s.variant)} cap="問いの点と設定" testId="os-predict" />
      ) : (
        <Lines lines={CHECK_FACTS} cap="質問の点と設定" testId={step === 3 ? "os-check" : "os-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const sim = opcSim(v, s.actions);
  const now = () => opcSim(v, drillState(log.all(), unitId, OPC_VARIANTS, "").actions);
  const turn = (k: Knob, d: number) => {
    const steps = KNOB_STEPS[k];
    const i = steps.indexOf(now()[k]);
    const to = steps[(i + d + steps.length) % steps.length];
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "set", knob: k, to } });
  };
  const cyc = cycleOf(sim);
  const used = revisedSampling(sim.sampling, OPC_MIN_SAMPLING_MS);
  const oldestSent = cyc.sent[0];
  return (
    <div class="wo-scene dr-pad sl-scene">
      <div class="sl-ctl os-ctl">
        {KNOBS.map((k) => (
          <KnobCtl
            key={k}
            label={KNOB_LABEL[k]}
            prevLabel={`${KNOB_LABEL[k]}を小さくする`}
            nextLabel={`${KNOB_LABEL[k]}を大きくする`}
            onPrev={() => turn(k, -1)}
            onNext={() => turn(k, 1)}
          >
            <span class="os-knob">
              <small>{KNOB_LABEL[k]}</small>
              <span class="lcd" data-testid={`os-${k}`}>
                {knobText(k, sim[k])}
              </span>
            </span>
          </KnobCtl>
        ))}
      </div>
      <figure class="sl-line" data-testid="os-cycle" aria-live="polite">
        <figcaption class="cap">
          サーバーが返したサンプリング間隔: <b data-testid="os-used">{used}ms</b>
          {used !== sim.sampling ? `（頼んだのは ${sim.sampling}ms）` : ""}
        </figcaption>
        <ol class="os-samples" aria-label="値を見た時刻">
          {cyc.sampled.map((t) => {
            const sent = cyc.sent.includes(t);
            const flag = sent && cyc.overflow && t === oldestSent;
            return (
              <li key={t} class={sent ? "hit" : "off"}>
                <b>{t}ms</b>
                <span>{sent ? (flag ? "通知に入る・印" : "通知に入る") : "捨てる"}</span>
              </li>
            );
          })}
        </ol>
        <p class="os-sum" data-testid="os-sum">
          通知に入った値 <b>{cyc.sent.length}個</b>・捨てた値 <b>{cyc.dropped.length}個</b>・印{" "}
          <b>{cyc.overflow ? "あり" : "なし"}</b>
        </p>
      </figure>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = opcSim(s.variant, s.actions);
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {OPC_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">
        場面: <b>{premiseOf(s.variant)}</b>
      </p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {sim.done.length} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((k) => {
          const on = sim.done.includes(k);
          const tx = taskText(k);
          return (
            <li key={k} class={on ? "ok" : ""} data-task={k}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{tx.title}</b>
                <span class="tx">{on ? tx.done : "上のつまみで ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done.length === TASKS.length && (
        <p class="pr-done qv-done">
          <Icon name="check_circle-fill" />
          <span>{OPC_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: the product reads OPC UA by polling, never with this service. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、OPC UA の Subscription を作りません。点ごとの
        collection_interval_s（既定 60秒）ごとに、値を Read で読みに行きます。Subscription
        は書き込みではありませんが、作るとサーバーの中に、送り続けるための状態（数の上限や期限のあるもの）が残ります。この製品は、それを決めきれるまで作らないと決めていて（製品の決定
        D1）、CreateSubscription などのサービスの名前がソースに入ると、読み取り専用の検査が落ちます。
      </span>
    </p>
  );
}

defineDrill<OpcVariant>({
  sim: "opcsub",
  variants: OPC_VARIANTS,
  nextPreviewUnit: "3-1",
  vars: opcVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: (v) => opcSheetTouch(v),
  sheetStage: opcSheetStage,
  touchGate: (s) =>
    opcSim(s.variant, s.actions).done.length === TASKS.length
      ? { ok: true, hint: "3つをためしました" }
      : { ok: false, hint: "3つをためすと次へ進めます" },
});
