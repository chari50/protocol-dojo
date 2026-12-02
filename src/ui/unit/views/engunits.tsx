import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  AHU1,
  CHECK_FACTS,
  ENGUNITS_DONE,
  ENGUNITS_VARIANTS,
  ENGUNITS_WORDS,
  type EngUnitsVariant,
  engUnitsSheetStage,
  engUnitsSheetTouch,
  engUnitsSim,
  engUnitsVars,
  feedback,
  fmt,
  KW_READINGS,
  PM9,
  POINT_LABEL,
  POINTS,
  type PointKey,
  predictFacts,
  RA_READINGS,
  raGraph,
  resultLine,
  TASKS,
  UNIT_CHOICES,
} from "./engunits-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";
import "./units-4-7-4-8.css";

/**
 * Unit 4-7 「単位の取り違え」: the learner switches which point to look at (sim_action `point`)
 * and its points.csv unit (`unit`); the cloud's graph and the hour's energy follow
 * (src/engine/engunits.ts).
 */

type P = DrillProps<EngUnitsVariant>;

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
        <Facts caption="読む点" facts={predictFacts(s.variant)} testId="eu-predict" />
      ) : (
        <Facts caption="質問の点" facts={CHECK_FACTS} testId={step === 3 ? "eu-check" : "eu-term"} />
      )}
    </div>
  );
}

const W = 300;
const H = 118;
const X0 = 34;
const X1 = W - 10;

/** The cloud's graph: AHU-1 on a fixed ℃ axis, or PM-9's minute readings. */
function Graph({ point, unit }: { point: PointKey; unit: string }) {
  if (point === "ra") {
    const lo = -10;
    const hi = 30;
    const y = (v: number) => 10 + ((hi - v) / (hi - lo)) * 86;
    const vals = raGraph(unit as "degC" | "degF");
    const step = (X1 - X0) / (vals.length - 1);
    const pts = vals.map((v, i) => `${X0 + i * step},${y(v)}`).join(" ");
    return (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`グラフ: ${resultLine("ra", unit)}`}>
        {[30, 0, -10].map((t) => (
          <g key={t}>
            <line class={t === 0 ? "eu-zero" : "eu-grid"} x1={X0} x2={X1} y1={y(t)} y2={y(t)} />
            <text class="qv-t" x={X0 - 4} y={y(t) + 4} text-anchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        <polyline class="qv-line" points={pts} />
        {RA_READINGS.map((r, i) =>
          i % 2 === 0 ? (
            <text key={r.time} class="qv-t" x={X0 + i * step} y={H - 4} text-anchor="middle">
              {r.time}
            </text>
          ) : null,
        )}
      </svg>
    );
  }
  const hi = 60;
  const y = (v: number) => 10 + ((hi - v) / hi) * 86;
  const step = (X1 - X0) / (KW_READINGS.length - 1);
  const pts = KW_READINGS.map((v, i) => `${X0 + i * step},${y(v)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`グラフ: ${PM9.point}、${resultLine("kw", unit)}`}>
      {[60, 0].map((t) => (
        <g key={t}>
          <line class="eu-grid" x1={X0} x2={X1} y1={y(t)} y2={y(t)} />
          <text class="qv-t" x={X0 - 4} y={y(t) + 4} text-anchor="end">
            {t}
          </text>
        </g>
      ))}
      <text class="qv-t" x={X0 + 2} y={y(hi) + 14}>
        {unit}
      </text>
      <polyline class="qv-line" points={pts} />
      {["10:00", "10:30", "11:00"].map((t, i) => (
        <text key={t} class="qv-t" x={X0 + (i * (X1 - X0)) / 2} y={H - 4} text-anchor="middle">
          {t}
        </text>
      ))}
    </svg>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = engUnitsSim(s.actions);
  const now = () => engUnitsSim(drillState(log.all(), unitId, ENGUNITS_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const point = sim.point;
  const unit = sim.units[point];
  return (
    <div class="wo-scene dr-pad sl-scene">
      <fieldset class="fx-orders fx-two">
        <legend>見る点</legend>
        {POINTS.map((k) => (
          <button
            key={k}
            type="button"
            class={`btn ${point === k ? "solid" : ""}`}
            aria-pressed={point === k}
            onClick={() => act({ action: "point", to: k })}
          >
            {POINT_LABEL[k]}
          </button>
        ))}
      </fieldset>
      <figure class="qv-graph" data-testid="eu-graph">
        <figcaption class="cap">
          {point === "ra"
            ? `クラウドのグラフ（${AHU1.name}の${AHU1.point}、℃）`
            : `クラウドのグラフ（${PM9.name}の${PM9.point}、1分ごと）`}
        </figcaption>
        <Graph point={point} unit={unit} />
      </figure>
      <fieldset class="fx-orders fx-two">
        <legend>points.csv の unit</legend>
        {UNIT_CHOICES[point].map((u) => (
          <button
            key={u}
            type="button"
            class={`btn ${unit === u ? "solid" : ""}`}
            aria-pressed={unit === u}
            onClick={() => act({ action: "unit", point: now().point, to: u })}
          >
            {u}
          </button>
        ))}
      </fieldset>
      <p class="t4-tol" data-testid="eu-result">
        {resultLine(point, unit)}
      </p>
      <p class="pr-fb" aria-live="polite" data-testid="eu-fb">
        {s.actions.length ? feedback(point, unit) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = engUnitsSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {ENGUNITS_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="eu-done">
          <Icon name="check_circle-fill" />
          <span>{ENGUNITS_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: how the product carries the unit. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、points.csv の unit 列の文字を、送るデータの unit
        にそのまま入れ、値を単位に合わせて直しません。gateway import-ede は、BACnet
        の点の一覧にある単位の番号（62 は degC、64 は degF、48 は kW、19 は kWh）を unit
        の文字にします。gateway lint-points は、同じ単位の書き方が混ざっている点（℃ と degC
        など）と、単位のない数の点を知らせます。
      </span>
    </p>
  );
}

defineDrill<EngUnitsVariant>({
  sim: "engunits",
  variants: ENGUNITS_VARIANTS,
  nextPreviewUnit: "4-8",
  vars: engUnitsVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => engUnitsSheetTouch(),
  sheetStage: engUnitsSheetStage,
  touchGate: (s) =>
    engUnitsSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
