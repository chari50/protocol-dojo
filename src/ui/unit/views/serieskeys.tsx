import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_FACTS,
  COLS,
  countsFor,
  countText,
  DAY_LABEL,
  DAYS,
  keysText,
  predictFacts,
  SERIES_DONE,
  SERIES_VARIANTS,
  SERIES_WORDS,
  type SeriesVariant,
  seriesSheetStage,
  seriesSheetTouch,
  seriesSim,
  seriesVars,
  stateNote,
  TASKS,
  TOUCH_SCENE,
} from "./serieskeys-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";
import "./units-4-7-4-8.css";
import "./units-7-5-7-6.css";

/**
 * Unit 7-6: the learner adds or removes a column that tells series apart (sim_action `col`);
 * the counts after a day, 30 days and a year come from src/engine/serieskeys.ts.
 */

type P = DrillProps<SeriesVariant>;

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
        <Facts caption="送る点" facts={predictFacts(s.variant)} testId="sk-predict" />
      ) : (
        <Facts caption="質問の点" facts={CHECK_FACTS} testId={step === 3 ? "sk-check" : "sk-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const sim = seriesSim(s.actions);
  const counts = countsFor(sim.on);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad sl-scene">
      <fieldset class="fx-orders ag-three sk-cols">
        <legend>系列を分ける列に足す</legend>
        {COLS.map((c) => (
          <button
            key={c}
            type="button"
            class={`btn ${sim.on.has(c) ? "solid" : ""}`}
            aria-pressed={sim.on.has(c)}
            onClick={() => act({ action: "col", col: c })}
          >
            {c}
          </button>
        ))}
      </fieldset>
      <figure class="ct-table" data-testid="sk-table">
        <figcaption class="cap">系列の数（いちばん多い場合）。列: {keysText(sim.on)}</figcaption>
        <table>
          <thead>
            <tr>
              {DAYS.map((d) => (
                <th key={d} scope="col">
                  {DAY_LABEL[d]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr class="hot">
              {counts.map((n, i) => (
                <td key={DAYS[i]}>{countText(n)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </figure>
      <p class="pr-fb" aria-live="polite" data-testid="sk-fb">
        {sim.last ? stateNote(sim.on) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = seriesSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <p class="ag-scene">{TOUCH_SCENE}</p>
      <dl class="p1-points qv-words" aria-label="ことば">
        {SERIES_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="sk-done">
          <Icon name="check_circle-fill" />
          <span>{SERIES_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product sends per read, and how its own /metrics stays small. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、送る1件ごとに measurement_id と timestamp
        を付けます。どちらも読んだ回ごとに違う値なので、受け取る側では、系列を分ける列に入れないようにします。製品が自分の状態を出す
        /metrics も、読めない点を点ごとの系列にせず、点の数（gateway_points_failing）として出し、tag_name
        をラベルに入れません。
      </span>
    </p>
  );
}

defineDrill<SeriesVariant>({
  sim: "serieskeys",
  variants: SERIES_VARIANTS,
  nextPreviewUnit: "7-7",
  vars: seriesVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => seriesSheetTouch(),
  sheetStage: seriesSheetStage,
  touchGate: (s) =>
    seriesSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
