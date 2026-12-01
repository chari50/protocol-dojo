import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CARDS,
  CHECK_POINTS,
  COL_LABEL,
  COLS,
  type Col,
  placed,
  SERIES_DONE,
  SERIES_VARIANTS,
  SERIES_WORDS,
  type SeriesVariant,
  STAGE_RECORDS,
  seriesFeedback,
  seriesProgress,
  seriesSheetStage,
  seriesSheetTouch,
  seriesVars,
  TIME_LABEL,
} from "./series-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";

/**
 * Unit 7-2 「系列を分ける列と値の列」: the items of a json_v1 item, one card at a time, sorted into
 * the DB's columns (sim_action `sort`). The stage shows the columns placed so far and the records
 * the series counts in the notes are taken from (src/engine/tsdb.ts).
 */

type P = DrillProps<SeriesVariant>;

function Stage(p: P) {
  const { step, s, unit, emit, t } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="hs-flow" aria-label="場面">
          <li>
            <Icon name="sensors" />
            <span>{t("AHU-1: {n}点を{e}ごとに読む")}</span>
          </li>
          <li>
            <Icon name="router" />
            <span>ゲートウェイ: 読んだ回ごとに json_v1 の1件を送る（1-8・3-1）</span>
          </li>
          <li>
            <Icon name="cloud" />
            <span>クラウドの DB: 昨日の1日分をためた</span>
          </li>
        </ul>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="t7-rows t7-tight" aria-label="送る点" data-testid="se-check">
          {CHECK_POINTS.map((c) => (
            <li key={c.tag}>
              {c.tag}（{c.short}）: {c.value}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <Columns sorted={CARDS.map((c) => c.key)} />
    </div>
  );
}

/** The DB's columns placed so far. */
function Columns({ sorted }: { sorted: readonly string[] }) {
  const cols = placed(sorted);
  const box = (label: string, keys: readonly string[]) => (
    <div key={label}>
      <dt>{label}</dt>
      <dd>{keys.length ? keys.join("・") : "―"}</dd>
    </div>
  );
  return (
    <dl class="t7-cols" aria-label="DB の列" data-testid="se-cols">
      {box(COL_LABEL.series, cols.series)}
      {box(COL_LABEL.read, cols.read)}
      {box(TIME_LABEL, cols.time)}
    </dl>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = seriesProgress(s.actions);
  const pick = (col: Col) => {
    const c = seriesProgress(drillState(log.all(), unitId, SERIES_VARIANTS, "").actions).current;
    if (!c) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "sort", card: c.key, pick: col },
    });
  };
  const c = prog.current;
  return (
    <div class="wo-scene dr-pad">
      {c ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="se-card">
            <b class="t7-item">
              "{c.key}": {c.shown}
            </b>
            <span>AHU-1.RA-T を読んだ回の json_v1 の1件から。クラウドの DB では、どの列に入れる？</span>
          </p>
          <fieldset class="pr-picks" aria-label={`${c.key} を入れる列`}>
            {COLS.map((col) => (
              <button key={col} type="button" class="pr-pick" onClick={() => pick(col)}>
                {COL_LABEL[col]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done" data-testid="se-done">
          <Icon name="check_circle-fill" />
          <span>{SERIES_DONE}</span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="se-fb">
        {prog.last ? seriesFeedback(prog.last) : ""}
      </p>
      <Columns sorted={prog.sorted} />
      <div class="t7-recs">
        <table data-testid="se-recs">
          <caption>昨日 13:00〜13:20 に送った{STAGE_RECORDS.length}件</caption>
          <thead>
            <tr>
              <th scope="col">時刻</th>
              <th scope="col">tag_name</th>
              <th scope="col">value</th>
              <th scope="col">quality</th>
            </tr>
          </thead>
          <tbody>
            {STAGE_RECORDS.map((r) => (
              <tr key={String(r.measurement_id)}>
                <td>{r.time}</td>
                <td>{r.tag_name}</td>
                <td>{r.value === null ? "null" : String(r.value)}</td>
                <td>{r.quality}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = seriesProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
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
          {prog.sorted.length} / {CARDS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {CARDS.map((c) => {
          const on = prog.sorted.includes(c.key);
          return (
            <li
              key={c.key}
              class={`${on ? "ok" : ""}${prog.current?.key === c.key ? " now" : ""}`}
              data-task={c.key}
            >
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{c.key}</b>
                <span class="tx">
                  {on ? `${COL_LABEL[c.col]}に入れます。` : "上のカードで選びましょう。"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** 用語と完了: the words the official documents use. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        文書の例: InfluxDB
        の文書は、タグは索引が付き、フィールドは索引が付かないと書き、読んだ回ごとに変わる値や数値はフィールドに入れるよう勧めています。Prometheus
        の文書は、系列を分ける列をラベルと呼び、ラベルの値が1つ変わると新しい系列になると書いています。facility-point-gateway
        は json_v1 の1件を送るだけで、どの項目をどの列に入れるかは、受け取るクラウドの側で決めます。
      </span>
    </p>
  );
}

defineDrill<SeriesVariant>({
  sim: "series",
  variants: SERIES_VARIANTS,
  nextPreviewUnit: "7-3",
  vars: seriesVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => seriesSheetTouch(),
  sheetStage: seriesSheetStage,
  touchGate: (s) =>
    seriesProgress(s.actions).done
      ? { ok: true, hint: `${CARDS.length}つの項目を振り分けました` }
      : { ok: false, hint: `${CARDS.length}つの項目を振り分けると次へ進めます` },
});
