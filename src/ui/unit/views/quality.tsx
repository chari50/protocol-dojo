import type { Fault, SendMode, SentItem } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { RoutePath } from "../../parts/route-path";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  FAULT_LABEL,
  graphText,
  JSON_RECALL,
  lastItemJson,
  MODE_LABEL,
  QUALITY_DONE,
  QUALITY_VARIANTS,
  QUALITY_WORDS,
  type QualityVariant,
  qualityProgress,
  qualitySheetTouch,
  qualityVars,
  readTimes,
  sentFor,
  TASKS,
  taskText,
} from "./quality-variants";
import "./intro.css";
import "./val.css";

/**
 * Unit 5-1 「値・品質・時刻の3点セット」: cut the sensor wire or the line to the gateway and
 * switch how failed reads are sent; the cloud's graph and the last item sent follow. Each
 * switch is a sim_action `fault` or `mode`.
 */

type P = DrillProps<QualityVariant>;

const FAULT_KEYS: readonly Fault[] = ["none", "sensor", "comm"];
const MODE_KEYS: readonly SendMode[] = ["fill", "quality"];

/** The cloud's graph: a line through the values; reads without a value are marked ×. */
export function Graph({
  v,
  items,
  faultFrom,
}: {
  v: QualityVariant;
  items: readonly SentItem[];
  faultFrom?: number;
}) {
  const W = 320;
  const H = 132;
  const x0 = 26;
  const step = (W - 2 * x0) / (items.length - 1);
  const lo = Math.min(...v.values) - 0.3;
  const hi = Math.max(...v.values) + 0.3;
  const y = (val: number) => 14 + ((hi - val) / (hi - lo)) * 76;
  const times = readTimes(v);
  const runs: string[] = [];
  let run: string[] = [];
  items.forEach((s, i) => {
    if (s.value === null) {
      if (run.length) runs.push(run.join(" "));
      run = [];
    } else run.push(`${x0 + i * step},${y(s.value)}`);
  });
  if (run.length) runs.push(run.join(" "));
  const marked = items.map((s, i) => ({ s, i })).filter(({ s }) => s.quality && s.quality !== "good");
  const bandFrom = marked[0]?.i;
  return (
    <figure class="qv-graph" data-testid="graph">
      <figcaption class="cap">クラウドのグラフ（{v.point}）</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={graphText(v, items)}>
        {bandFrom !== undefined ? (
          <rect
            class="qv-band"
            x={x0 + bandFrom * step - step / 2}
            y={6}
            width={(items.length - bandFrom) * step}
            height={98}
          />
        ) : null}
        {faultFrom !== undefined && bandFrom === undefined ? (
          <line
            class="qv-cut"
            x1={x0 + (faultFrom - 0.5) * step}
            x2={x0 + (faultFrom - 0.5) * step}
            y1={6}
            y2={104}
          />
        ) : null}
        {runs.map((pts) => (
          <polyline key={pts} class="qv-line" points={pts} />
        ))}
        {items.map((s, i) =>
          s.value === null ? (
            <text key={times[i]} class="qv-x" x={x0 + i * step} y={98} text-anchor="middle">
              ×
            </text>
          ) : (
            <circle key={times[i]} class="qv-dot" cx={x0 + i * step} cy={y(s.value)} r={3.5} />
          ),
        )}
        {bandFrom !== undefined ? (
          <text class="qv-q" x={x0 + bandFrom * step} y={20}>
            {items[bandFrom]?.quality}
          </text>
        ) : null}
        {times.map((t, i) =>
          i % 2 === 0 ? (
            <text key={t} class="qv-t" x={x0 + i * step} y={124} text-anchor="middle">
              {t}
            </text>
          ) : null,
        )}
      </svg>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad">
        <RoutePath open={["A"]} focus="B" caption={`区間B（制御盤→ゲートウェイ）が ${v.down}分切れる`} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad">
        <RoutePath open={["A", "B"]} focus="B" caption="冷凍機 R-1 の制御盤から、OPC UA で1分ごとに読む" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <Graph v={v} items={sentFor(v, "comm", "quality")} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = qualityProgress(s.actions);
  const now = () => qualityProgress(drillState(log.all(), unitId, QUALITY_VARIANTS, "").actions);
  const send = (payload: { action: "fault"; fault: Fault } | { action: "mode"; mode: SendMode }) => {
    const n = now();
    if (
      (payload.action === "fault" && n.fault === payload.fault) ||
      (payload.action === "mode" && n.mode === payload.mode)
    )
      return;
    emit({ type: "sim_action", variant_id: v.id, payload });
  };
  const items = sentFor(v, prog.fault, prog.mode);
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>R-1 制御盤 → GW-1</span>
          <span class="proto">OPC UA・1分ごと</span>
        </div>
        <fieldset class="rg-forms" aria-label="故障">
          {FAULT_KEYS.map((f) => (
            <button
              key={f}
              type="button"
              class="rg-form"
              aria-pressed={prog.fault === f}
              onClick={() => send({ action: "fault", fault: f })}
            >
              {FAULT_LABEL[f]}
            </button>
          ))}
        </fieldset>
        <fieldset class="rg-forms qv-modes" aria-label="送り方">
          {MODE_KEYS.map((m) => (
            <button
              key={m}
              type="button"
              class="rg-form"
              aria-pressed={prog.mode === m}
              onClick={() => send({ action: "mode", mode: m })}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </fieldset>
      </div>
      <Graph v={v} items={items} faultFrom={prog.fault === "none" ? undefined : v.faultFrom} />
      <figure class="wo-json dr-json" data-testid="last-item">
        <figcaption class="cap">最後に送った1件</figcaption>
        {lastItemJson(v, prog.fault, prog.mode)}
      </figure>
      <p class="qv-recall" data-testid="json-recall">
        {JSON_RECALL}
      </p>
      <span
        class="vh"
        aria-live="polite"
      >{`故障は「${FAULT_LABEL[prog.fault]}」、送り方は「${MODE_LABEL[prog.mode]}」です。`}</span>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = qualityProgress(s.actions);
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {QUALITY_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {prog.reached} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((t, i) => {
          const on = i < prog.reached;
          const tx = taskText(t, v);
          return (
            <li key={t} class={`${on ? "ok" : ""}${i === prog.reached ? " now" : ""}`} data-task={t}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{tx.title}</b>
                <span class="tx">{on ? tx.done : "上のボタンで ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {prog.done && (
        <p class="pr-done qv-done">
          <Icon name="check_circle-fill" />
          <span>{QUALITY_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<QualityVariant>({
  sim: "quality",
  variants: QUALITY_VARIANTS,
  nextPreviewUnit: "5-2",
  vars: qualityVars,
  Stage,
  Touch,
  sheetTouch: qualitySheetTouch,
  touchGate: (s) =>
    qualityProgress(s.actions).done
      ? { ok: true, hint: "3つともためしました" }
      : { ok: false, hint: "3つを順にためすと次へ進めます" },
});
