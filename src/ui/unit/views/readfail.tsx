import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  auditLine,
  CHECK_FACTS,
  itemLine,
  METER,
  POINT,
  predictFacts,
  READFAIL_DONE,
  READFAIL_VARIANTS,
  READFAIL_WORDS,
  type ReadfailVariant,
  readFeedback,
  readfailProgress,
  readfailSheetStage,
  readfailSheetTouch,
  readfailVars,
  readRows,
  STATES,
  TASKS,
} from "./readfail-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";

/**
 * Unit 2-6 「返事がない・断られた・エラーが返った」: the learner changes how the meter behaves
 * (sim_action `state`) and reads once (`read`). Attempts, time to give up, the audit line and
 * the item sent come from src/engine/readfail.ts.
 */

type P = DrillProps<ReadfailVariant>;

function Facts({
  caption,
  facts,
  testId,
  cloud,
}: {
  caption: string;
  facts: readonly string[];
  testId: string;
  cloud?: boolean;
}) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <p class="sl-hop">
        <span>{cloud ? "電力量計" : METER.name}</span>
        <span class="arw">→</span>
        <span>ゲートウェイ</span>
        {cloud && (
          <>
            <span class="arw">→</span>
            <span>クラウド</span>
          </>
        )}
      </p>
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
        <Facts caption="読む点と設定" facts={predictFacts(s.variant)} testId="fl-predict" />
      ) : (
        <Facts
          caption="質問の電力量計"
          facts={CHECK_FACTS}
          testId={step === 3 ? "fl-check" : "fl-term"}
          cloud
        />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = readfailProgress(s.actions);
  const now = () => readfailProgress(drillState(log.all(), unitId, READFAIL_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) => emit({ type: "sim_action", variant_id: v.id, payload });
  const turn = (d: number) => {
    const n = STATES.length;
    act({ action: "state", to: (now().step + d + n) % n });
  };
  const state = STATES[prog.step] ?? STATES[0];
  const last = prog.last;
  const failed = last !== null && last.error !== null;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line" data-testid="fl-scene">
        <figcaption class="cap">
          {METER.name}（{METER.host}:{METER.port}）
        </figcaption>
        <p class="sl-hop">
          <span>{POINT.label}</span>
          <span class="arw">
            保持レジスタ {POINT.address}・{POINT.address + 1}
          </span>
        </p>
        <p class="t4-tol">timeout_s 5秒・retries 2（既定）</p>
      </figure>
      <div class="sl-ctl">
        <Knob
          label="PM-14 の様子"
          prevLabel="前の様子にする"
          nextLabel="次の様子にする"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="fl-state">
            {state?.label}
          </span>
        </Knob>
        <button class="btn solid" type="button" onClick={() => act({ action: "read" })}>
          1回読む
        </button>
      </div>
      {last && (
        <>
          <figure class={`ts-times sl-rows`} data-testid="fl-result">
            <figcaption class="cap">「{last.state.label}」で読んだ結果</figcaption>
            <dl>
              {readRows(last).map(([a, b]) => (
                <div key={a} class={failed ? "hot" : ""}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
          </figure>
          <div class={`sl-io ${failed ? "is-exc" : "is-ok"} fl-lines`} data-testid="fl-lines">
            <p>
              <span class="lab">監査ログ</span>
              <code class="tx">{auditLine(last)}</code>
            </p>
            <p>
              <span class="lab">送る1件</span>
              <code class="tx">{itemLine(last)}</code>
            </p>
          </div>
        </>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="fl-fb">
        {last ? readFeedback(last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = readfailProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {READFAIL_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="fl-done">
          <Icon name="check_circle-fill" />
          <span>{READFAIL_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<ReadfailVariant>({
  sim: "readfail",
  variants: READFAIL_VARIANTS,
  nextPreviewUnit: "3-1",
  vars: readfailVars,
  Stage,
  Touch,
  sheetTouch: readfailSheetTouch,
  sheetStage: readfailSheetStage,
  touchGate: (s) =>
    readfailProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
