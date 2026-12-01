import { instantOf } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  ASK_READ,
  checkRows,
  dayClock,
  graphPoints,
  TOUCH_READ,
  TZ_CARDS,
  TZ_DONE,
  TZ_PICKS,
  TZ_VARIANTS,
  TZ_WORDS,
  type TzCard,
  type TzPick,
  type TzVariant,
  tzFeedback,
  tzPickLabels,
  tzProgress,
  tzSheetStage,
  tzSheetTouch,
  tzVars,
} from "./timezone-variants";
import "./intro.css";
import "./compare.css";

/**
 * Unit 5-3: card by card, say where a written time lands on a graph shown in Japan time
 * (sim_action `place`); the point then appears on the graph.
 */

type P = DrillProps<TzVariant>;

const W = 320;
const H = 74;
const PAD = 28;
const HOUR = 3600_000;

/** A strip from 12 hours before to 12 hours after the read, in Japan time. */
function Graph({ card }: { card: TzCard | null }) {
  const read = instantOf(TOUCH_READ);
  const x = (ms: number) => PAD + ((ms - (read - 12 * HOUR)) / (24 * HOUR)) * (W - 2 * PAD);
  const ticks = [-12, -6, 0, 6, 12].map((h) => read + h * HOUR);
  const pts = card ? graphPoints(card) : [];
  const label = pts.length
    ? `日本時間のグラフ。読んだ時刻 ${dayClock(read)} の点線に対し、点は ${pts.map((p) => p.label).join("・")}。`
    : `日本時間のグラフ。読んだ時刻 ${dayClock(read)} の点線だけがあります。`;
  return (
    <figure class="tz-graph" data-testid="tz-graph">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line class="tz-axis" x1={PAD} x2={W - PAD} y1={44} y2={44} />
        {ticks.map((t) => (
          <text key={t} class="tz-tick" x={x(t)} y={62} text-anchor="middle">
            {dayClock(t).replace("前の日の ", "前日").replace("次の日の ", "翌日")}
          </text>
        ))}
        <line class="tz-read" x1={x(read)} x2={x(read)} y1={8} y2={50} />
        <text class="tz-read-label" x={x(read) + 4} y={14}>
          読んだ時刻
        </text>
        {pts.map((p, i) => (
          <g key={p.label}>
            <circle
              class={`tz-pt ${p.kind === "off" ? "off" : p.kind === "maybe" ? "maybe" : ""}`}
              cx={x(p.ms)}
              cy={44}
              r={6}
            />
            <text class="tz-pt-label" x={x(p.ms)} y={i % 2 ? 72 : 32} text-anchor="middle">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>グラフは日本時間（前後12時間）</figcaption>
    </figure>
  );
}

function AskScene({ v }: { v: TzVariant }) {
  return (
    <ul class="cm-rows" aria-label="問いの場面">
      <li>
        <b>読んだ時刻</b>
        <span>
          日本時間の {ASK_READ.slice(0, 10)} {ASK_READ.slice(11, 19)}
        </span>
      </li>
      <li>
        <b>AI が書いた時刻</b>
        <span class="tz-ts">{v.written}</span>
      </li>
      <li>
        <b>グラフ</b>
        <span>日本時間で表示する</span>
      </li>
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1 || step === 4)
    return (
      <div class="wo-scene dr-pad cm-pad">
        <AskScene v={s.variant} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad cm-pad">
      <ul class="cm-rows" aria-label="確認の場面">
        {checkRows().map(([a, b]) => (
          <li key={a}>
            <b>{a}</b>
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = tzProgress(s.actions);
  const cur = prog.current;
  const labels = tzPickLabels();
  const pick = (k: TzPick) => {
    const now = tzProgress(drillState(log.all(), unitId, TZ_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "place", card: now.key, pick: k },
    });
  };
  const shown = prog.last?.right ? prog.last.card : null;
  return (
    <div class="wo-scene dr-pad cm-pad">
      <Graph card={shown} />
      {cur ? (
        <div class="pr-ask">
          <p class="cm-card" data-testid="tz-card">
            <small>冷凍機 R-1 の冷水出口温度（{TZ_CARDS.indexOf(cur) + 1}枚目）</small>
            <b class="tz-ts">{cur.written}</b>
            <span>日本時間のグラフでは、どこに並ぶ？</span>
          </p>
          <fieldset class="pr-picks" aria-label={`${cur.written} が並ぶ時刻`}>
            {TZ_PICKS.map((k) => (
              <button key={k} type="button" class="pr-pick" onClick={() => pick(k)}>
                {labels[k]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {TZ_CARDS.length}枚とも、グラフに並べました。
            <small>{TZ_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="tz-fb">
        {prog.last ? tzFeedback(prog.last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = tzProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {TZ_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>グラフに並べたカード</span>
        <span data-testid="tz-count">
          {prog.done.length} / {TZ_CARDS.length}
        </span>
      </div>
    </>
  );
}

defineDrill<TzVariant>({
  sim: "timezone",
  variants: TZ_VARIANTS,
  nextPreviewUnit: "5-4",
  vars: tzVars,
  Stage,
  Touch,
  sheetTouch: () => tzSheetTouch(),
  sheetStage: tzSheetStage,
  touchGate: (s) =>
    tzProgress(s.actions).finished
      ? { ok: true, hint: "全部のカードをグラフに並べました" }
      : { ok: false, hint: "全部のカードをグラフに並べると次へ進めます" },
});
