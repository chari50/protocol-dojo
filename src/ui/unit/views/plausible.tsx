import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  type Arrived,
  arrivedFor,
  at,
  CHECK_LINES,
  countsFor,
  fmtC,
  HOW_LABEL,
  HOWS,
  type How,
  PLAUSIBLE_DONE,
  PLAUSIBLE_PREMISE,
  PLAUSIBLE_PRODUCT,
  PLAUSIBLE_VARIANTS,
  PLAUSIBLE_WORDS,
  type PlausibleVariant,
  picked,
  plausibleNote,
  plausibleSheetStage,
  plausibleSheetTouch,
  plausibleTouch,
  plausibleVars,
  predictLines,
  SCENE_LABEL,
  SCENE_TEXT,
  SCENES,
  type Scene,
  TASK_COUNT,
} from "./plausible-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";

/**
 * Unit 5-7 「ありえない値と急な飛び」: two scenes (a value out of range, a real jump) × two handlings (drop,
 * mark and send), sim_action `scene` / `how`. The graph shows what reaches the cloud
 * (src/engine/valuecheck.ts).
 */

type P = DrillProps<PlausibleVariant>;

const W = 288;
const H = 96;
const LO = 14;
const HI = 24;
const x = (i: number, n: number) => 12 + (i * (W - 24)) / (n - 1);
const y = (v: number) => 8 + ((HI - Math.min(v, HI)) / (HI - LO)) * (H - 24);

function graphText(items: readonly Arrived[]): string {
  return `クラウドのグラフ。${items
    .map((it, i) =>
      it.value === null
        ? `${at(i)} は届いていない`
        : `${at(i)} は ${fmtC(it.value)}℃${it.marked ? "（uncertain）" : ""}`,
    )
    .join("、")}`;
}

function Graph({ items }: { items: readonly Arrived[] }) {
  const n = items.length;
  const pts = items.flatMap((it, i) =>
    it.value === null || it.marked ? [] : [`${x(i, n).toFixed(1)},${y(it.value).toFixed(1)}`],
  );
  return (
    <figure class="pl-graph">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={graphText(items)}>
        <line class="rn-axis" x1="0" y1={H - 14.5} x2={W} y2={H - 14.5} />
        <polyline class="rn-line" points={pts.join(" ")} />
        {items.map((it, i) =>
          it.value === null ? null : it.marked ? (
            <g key={`m${i}`}>
              <rect class="pl-mark" x={x(i, n) - 4} y={y(it.value) - 4} width={8} height={8} />
              {it.value > HI ? (
                <text class="pl-label" x={x(i, n) + 6} y={y(it.value) + 4}>
                  {fmtC(it.value)}↑
                </text>
              ) : null}
            </g>
          ) : (
            <circle key={`d${i}`} class="pl-dot" cx={x(i, n)} cy={y(it.value)} r={2.5} />
          ),
        )}
        {[0, 3, 6, 9].map((i) => (
          <text
            key={`t${i}`}
            class="pl-t"
            x={i === 0 ? 2 : i === n - 1 ? W - 2 : x(i, n)}
            y={H - 2}
            text-anchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
          >
            {at(i)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="t7-rows t7-tight" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="pl-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="pl-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={[`AHU-1 の給気温度（${at(0)}〜${at(9)}）`]} testId="pl-term" />
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const t = plausibleTouch(s.actions);
  const shown = picked(s.actions);
  const send = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const c = countsFor(t.scene, t.how);
  return (
    <div class="wo-scene dr-pad pl-stage">
      <fieldset class="ob-ctl st-two" aria-label="場面">
        {SCENES.map((sc: Scene) => (
          <button
            key={sc}
            type="button"
            class="rg-form"
            aria-pressed={t.scene === sc}
            onClick={() => t.scene !== sc && send({ action: "scene", scene: sc })}
          >
            {SCENE_LABEL[sc]}
          </button>
        ))}
      </fieldset>
      <p class="rt-scene" data-testid="pl-scene">
        {SCENE_TEXT[t.scene]}
      </p>
      <fieldset class="ob-ctl st-two" aria-label="扱い">
        {HOWS.map((h: How) => (
          <button
            key={h}
            type="button"
            class="rg-form"
            aria-pressed={shown && t.how === h}
            onClick={() => send({ action: "how", how: h })}
          >
            {HOW_LABEL[h]}
          </button>
        ))}
      </fieldset>
      {shown ? (
        <>
          <Graph items={arrivedFor(t.scene, t.how)} />
          <dl class="ob-counts st-two" aria-label="クラウドに届いたもの">
            <div>
              <dt>届いた件数</dt>
              <dd data-testid="pl-arrived">{c.arrived}</dd>
            </div>
            <div>
              <dt>uncertain の件数</dt>
              <dd data-testid="pl-marked">{c.marked}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p class="rt-scene">扱いのボタンを押すと、クラウドのグラフが出ます。</p>
      )}
      <p class="pr-fb st-fb" aria-live="polite" data-testid="pl-fb">
        {shown ? plausibleNote(t.scene, t.how) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const t = plausibleTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {PLAUSIBLE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {PLAUSIBLE_PREMISE}</p>
      <div class="wo-tried-h">
        <span>ためすこと（2つの場面 × 2つの扱い）</span>
        <span data-testid="task-count">
          {t.done.length} / {TASK_COUNT}
        </span>
      </div>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{PLAUSIBLE_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{PLAUSIBLE_PRODUCT}</span>
    </p>
  );
}

defineDrill<PlausibleVariant>({
  sim: "plausible",
  variants: PLAUSIBLE_VARIANTS,
  nextPreviewUnit: "5-8",
  vars: plausibleVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => plausibleSheetTouch(),
  sheetStage: plausibleSheetStage,
  touchGate: (s) =>
    plausibleTouch(s.actions).all
      ? { ok: true, hint: `${TASK_COUNT}つをためしました` }
      : { ok: false, hint: `${TASK_COUNT}つをためすと次へ進めます` },
});
