import { AGG_KINDS } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  AGG_DONE,
  AGG_VARIANTS,
  AGG_WORDS,
  type AggVariant,
  aggSheetStage,
  aggSheetTouch,
  aggSim,
  aggVars,
  CHECK_FACTS,
  cellKey,
  cellNote,
  cellText,
  KIND_LABEL,
  POINT_LABEL,
  POINT_NAME,
  POINTS,
  predictFacts,
  readsLine,
  TASKS,
  TOUCH_SCENE,
} from "./aggkind-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";
import "./units-4-7-4-8.css";
import "./units-7-5-7-6.css";

/**
 * Unit 7-5: the learner picks a point (sim_action `point`) and a way of summing it up (`agg`);
 * every number in the table comes from src/engine/aggkind.ts.
 */

type P = DrillProps<AggVariant>;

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
        <Facts caption="読む点" facts={predictFacts(s.variant)} testId="ag-predict" />
      ) : (
        <Facts caption="質問の点" facts={CHECK_FACTS} testId={step === 3 ? "ag-check" : "ag-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = aggSim(s.actions);
  const now = () => aggSim(drillState(log.all(), unitId, AGG_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad sl-scene">
      <fieldset class="fx-orders ag-three">
        <legend>見る点</legend>
        {POINTS.map((k) => (
          <button
            key={k}
            type="button"
            class={`btn ${sim.point === k ? "solid" : ""}`}
            aria-pressed={sim.point === k}
            onClick={() => act({ action: "point", to: k })}
          >
            {POINT_LABEL[k]}
          </button>
        ))}
      </fieldset>
      <fieldset class="fx-orders ag-three">
        <legend>出す数</legend>
        {AGG_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            class="btn"
            onClick={() => act({ action: "agg", point: now().point, kind: k })}
          >
            {KIND_LABEL[k]}
          </button>
        ))}
      </fieldset>
      <figure class="ct-table ag-table" data-testid="ag-table">
        <figcaption class="cap">
          {POINT_NAME[sim.point]}: {readsLine(sim.point)}
        </figcaption>
        <table>
          <thead>
            <tr>
              <th scope="col">点</th>
              {AGG_KINDS.map((k) => (
                <th key={k} scope="col">
                  {KIND_LABEL[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {POINTS.map((p) => (
              <tr key={p} class={p === sim.point ? "hot" : ""}>
                <th scope="row">{POINT_LABEL[p]}</th>
                {AGG_KINDS.map((k) => (
                  <td key={k}>{sim.cells.has(cellKey(p, k)) ? cellText(p, k) : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
      <p class="pr-fb" aria-live="polite" data-testid="ag-fb">
        {sim.last ? cellNote(sim.last.p, sim.last.k) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = aggSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <p class="ag-scene">{TOUCH_SCENE}</p>
      <dl class="p1-points qv-words" aria-label="ことば">
        {AGG_WORDS.map(([dt, dd]) => (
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
          const on = sim.tasks[t.key];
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
      {sim.done && (
        <p class="pr-done qv-done" data-testid="ag-done">
          <Icon name="check_circle-fill" />
          <span>{AGG_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: the product sends each value and leaves the summing up to the cloud. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、読んだ値を1件ずつ送り、平均・最大・差は出しません。points.csv
        の deadband
        列が空（既定）の点は読んだ回ごとに送ります。deadband（送るかを決める動きの幅）を書いた点は、起動してから最初の1回、値が
        deadband 以上動いたとき、quality が変わったとき、max_silence_s
        のあいだ送っていないときなどに送ります。そういう点で届いた値をそのまま平均すると、読んだ回の平均と違うことがあり、kWh
        の差も1時間分ではなくなります。平均・最大・差のどれを使うかは、クラウドで点ごとに決めます。
      </span>
    </p>
  );
}

defineDrill<AggVariant>({
  sim: "aggkind",
  variants: AGG_VARIANTS,
  nextPreviewUnit: "7-6",
  vars: aggVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => aggSheetTouch(),
  sheetStage: aggSheetStage,
  touchGate: (s) =>
    aggSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
