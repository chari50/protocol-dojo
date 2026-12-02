import type { TimedValue } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  AGE_LABEL,
  AGES,
  type Age,
  ageNote,
  ageView,
  CHECK_LINES,
  fmtC,
  predictLines,
  RETAIN_DONE,
  RETAIN_PREMISE,
  RETAIN_PREMISE_LEAD,
  RETAIN_PRODUCT,
  RETAIN_VARIANTS,
  RETAIN_WORDS,
  type RetainVariant,
  retainSheetStage,
  retainSheetTouch,
  retainTouch,
  retainVars,
} from "./retain-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-6-3-7-4.css";

/**
 * Unit 7-4 「古い値を残す期間と細かさ」: one day of a point, looked at 1, 40 and 400 days later
 * (sim_action `view`, age). The graph is drawn from what the DB still keeps (src/engine/retain.ts).
 */

type P = DrillProps<RetainVariant>;

const W = 288;
const H = 84;
const LO = 22;
const HI = 30;
const x = (minute: number) => (minute / 1440) * W;
const y = (v: number) => H - ((v - LO) / (HI - LO)) * H;

/** The day 0:00〜24:00: raw reads as a line, aggregates as steps over their windows. */
function Graph({ readings, raw }: { readings: readonly TimedValue[]; raw: boolean }) {
  const span = raw ? 0 : readings.length > 1 ? (readings[1]?.minute ?? 0) - (readings[0]?.minute ?? 0) : 1440;
  const pts = raw
    ? readings.map((r) => `${x(r.minute).toFixed(1)},${y(r.value).toFixed(1)}`)
    : readings.flatMap((r) => [
        `${x(r.minute).toFixed(1)},${y(r.value).toFixed(1)}`,
        `${x(r.minute + span).toFixed(1)},${y(r.value).toFixed(1)}`,
      ]);
  return (
    <figure class="rn-graph">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="この日の還気温度のグラフ"
        preserveAspectRatio="none"
      >
        <line class="rn-axis" x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} />
        <polyline class="rn-line" points={pts.join(" ")} />
      </svg>
      <div class="t7-ticks" aria-hidden="true">
        <span>0時</span>
        <span>6時</span>
        <span>12時</span>
        <span>18時</span>
        <span>24時</span>
      </div>
    </figure>
  );
}

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="hs-flow" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>
          <Icon name="schedule" />
          <span>{l}</span>
        </li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="rn-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="t7-rows t7-tight" aria-label="場面" data-testid="rn-check">
          {CHECK_LINES.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["クラウドの時系列DB（AHU-1 の還気温度）"]} testId="rn-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = retainTouch(s.actions);
  const view = (age: Age) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "view", age } });
  const v = t.current ? ageView(t.current) : null;
  return (
    <div class="wo-scene dr-pad rn-stage">
      <fieldset class="ob-ctl" aria-label="いつ見るか">
        {AGES.map((a) => (
          <button
            key={a}
            type="button"
            class="rg-form"
            aria-pressed={t.current === a}
            onClick={() => view(a)}
          >
            {AGE_LABEL[a]}
          </button>
        ))}
      </fieldset>
      {v && t.current ? (
        <>
          <Graph readings={v.readings} raw={t.current === 1} />
          <dl class="ob-counts rn-counts" aria-label="グラフの値">
            <div>
              <dt>描く値</dt>
              <dd data-testid="rn-drawn">{v.drawn}</dd>
            </div>
            <div class="ob-box">
              <dt>いちばん高い値</dt>
              <dd data-testid="rn-top">
                {fmtC(v.top.value)}℃<small>{v.topAt}</small>
              </dd>
            </div>
            <div>
              <dt>この日の値の数</dt>
              <dd data-testid="rn-count">{v.readings.length}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p class="rt-scene">上のボタンで、いつグラフを見るかを選びましょう。</p>
      )}
      <p class="pr-fb rt-fb" aria-live="polite" data-testid="rn-fb">
        {t.current ? ageNote(t.current) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = retainTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {RETAIN_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">
        場面: <b>{RETAIN_PREMISE_LEAD}</b>
        {RETAIN_PREMISE}
      </p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {t.seen.length} / {AGES.length}
        </span>
      </div>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{RETAIN_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{RETAIN_PRODUCT}</span>
    </p>
  );
}

defineDrill<RetainVariant>({
  sim: "retain",
  variants: RETAIN_VARIANTS,
  nextPreviewUnit: "7-5",
  vars: retainVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => retainSheetTouch(),
  sheetStage: retainSheetStage,
  touchGate: (s) =>
    retainTouch(s.actions).all
      ? { ok: true, hint: `${AGES.length}つの時点を見ました` }
      : { ok: false, hint: `${AGES.length}つの時点を見ると次へ進めます` },
});
