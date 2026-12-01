import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  BULK_DONE,
  BULK_NOTE,
  BULK_VARIANTS,
  BULK_WORDS,
  type BulkVariant,
  bulkProgress,
  bulkSheetStage,
  bulkSheetTouch,
  bulkVars,
  CHECK_FACTS,
  PANEL,
  PER_STEPS,
  predictFacts,
  requestText,
  roundFeedback,
  roundRows,
  SECONDS,
  TASKS,
  TOUCH_INTERVAL,
  TOUCH_POINTS,
} from "./bulk-variants";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";

/**
 * Unit 2-5 「500点を1秒ごとに読む設計」: the learner turns how many holding registers one
 * request asks for (sim_action `per`) and reads one round (`round`). Requests, the round's
 * length and the panel's reply come from src/engine/bulk.ts.
 */

type P = DrillProps<BulkVariant>;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <p class="sl-hop">
        <span>ゲートウェイ</span>
        <span class="arw">→ LAN →</span>
        <span>{testId === "bk-check" ? "制御盤" : PANEL.name}</span>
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
        <Facts caption="読む点と読み方" facts={predictFacts(s.variant)} testId="bk-predict" />
      ) : (
        <Facts caption="質問の制御盤" facts={CHECK_FACTS} testId={step === 3 ? "bk-check" : "bk-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = bulkProgress(s.actions);
  const now = () => bulkProgress(drillState(log.all(), unitId, BULK_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) => emit({ type: "sim_action", variant_id: v.id, payload });
  const turn = (d: number) => {
    const n = PER_STEPS.length;
    act({ action: "per", to: (now().step + d + n) % n });
  };
  const per = PER_STEPS[prog.step] ?? 1;
  const last = prog.last;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line" data-testid="bk-scene">
        <figcaption class="cap">
          {PANEL.name}（{PANEL.host}:{PANEL.port}）
        </figcaption>
        <p class="sl-hop">
          <span>保持レジスタ {TOUCH_POINTS}個</span>
          <span class="arw">アドレス 0〜{TOUCH_POINTS - 1}</span>
        </p>
        <p class="t4-tol">
          {TOUCH_INTERVAL}秒ごとに読む・返事まで 1回 {SECONDS}秒。{BULK_NOTE}
        </p>
      </figure>
      <div class="sl-ctl">
        <Knob
          label="1回に読む数"
          prevLabel="1回に読む数を減らす"
          nextLabel="1回に読む数を増やす"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="bk-per">
            1回に {per}個
          </span>
        </Knob>
        <button class="btn solid" type="button" onClick={() => act({ action: "round" })}>
          1周読む
        </button>
      </div>
      {last && (
        <>
          <div
            class={`sl-io ${last.reply.kind === "values" && last.fits ? "is-ok" : "is-exc"}`}
            data-testid="bk-io"
          >
            <p>
              <span class="lab">要求</span>
              <span class="tx">{requestText(last.per)}</span>
            </p>
          </div>
          <figure class="ts-times sl-rows" data-testid="bk-round">
            <figcaption class="cap">{last.per}個ずつで1周読んだ結果</figcaption>
            <dl>
              {roundRows(last).map(([a, b]) => (
                <div key={a} class={last.reply.kind === "exception" || !last.fits ? "hot" : ""}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
          </figure>
        </>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="bk-fb">
        {last ? roundFeedback(last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = bulkProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {BULK_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="bk-done">
          <Icon name="check_circle-fill" />
          <span>{BULK_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<BulkVariant>({
  sim: "bulk",
  variants: BULK_VARIANTS,
  nextPreviewUnit: "3-1",
  vars: bulkVars,
  Stage,
  Touch,
  sheetTouch: bulkSheetTouch,
  sheetStage: bulkSheetStage,
  touchGate: (s) =>
    bulkProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
