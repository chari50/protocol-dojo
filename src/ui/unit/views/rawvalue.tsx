import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_VARIANT,
  minus,
  pointOf,
  RAW_DONE,
  RAW_RECALL,
  RAW_VARIANTS,
  RAW_WORDS,
  type RawPoint,
  type RawVariant,
  rawFeedback,
  rawJson,
  rawProgress,
  rawSheetStage,
  rawSheetTouch,
  rawVars,
} from "./rawvalue-variants";
import "./intro.css";
import "./theme4.css";

/**
 * Unit 4-1 「生の値と工学値」: one point at a time, pick the number that goes into `value`
 * from the register list's scale and offset; the payload then shows `raw` next to `value`.
 * Each pick is a sim_action `value`.
 */

type P = DrillProps<RawVariant>;

/** The register list: 点・倍率・足す数, and the raw values when `raw` is set. */
function RegisterList({ v, points, raw }: { v: RawVariant; points: readonly RawPoint[]; raw?: boolean }) {
  return (
    <table class={raw ? "t4-list t4-dense" : "t4-list"}>
      <caption>{v.device} のレジスタ表</caption>
      <thead>
        <tr>
          <th scope="col">点</th>
          <th scope="col">倍率</th>
          <th scope="col">足す数</th>
          {raw ? <th scope="col">生の値</th> : null}
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.key}>
            <th scope="row">
              {p.name}（{p.unitLabel}）
            </th>
            <td class="num">×{p.scale}</td>
            <td class="num">{minus(p.offset)}</td>
            {raw ? <td class="num">{p.raw}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad t4-scene">
        <RegisterList v={v} points={[pointOf(v, v.ask)]} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  const c = CHECK_VARIANT;
  return (
    <div class="wo-scene dr-pad t4-scene">
      <RegisterList v={c} points={c.points} raw />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = rawProgress(v, s.actions);
  const cur = prog.current;
  const pick = (n: number) => {
    const now = rawProgress(v, drillState(log.all(), unitId, RAW_VARIANTS, "").actions).current;
    if (!now) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "value", point: now.key, pick: n } });
  };
  const shownPoint = prog.last?.right ? prog.last.point : null;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <ul class="pr-tiles t4-tiles" aria-label="読む点">
        {v.points.map((pt) => {
          const on = prog.done.includes(pt.key);
          return (
            <li
              key={pt.key}
              class={`${on ? "ok" : ""}${cur?.key === pt.key ? " now" : ""}`}
              data-point={pt.key}
            >
              <b>{pt.name}</b>
              <span class="pr-proto">{on ? `${pt.value}${pt.unitLabel}` : "？"}</span>
            </li>
          );
        })}
      </ul>
      {cur ? (
        <div class="pr-ask">
          <p class="t4-card" data-testid="rv-card">
            <small>{v.device} のレジスタ表</small>
            <b>{cur.name}</b>
            倍率 ×{cur.scale}・足す数 {minus(cur.offset)}（単位 {cur.unitLabel}）
            <span class="t4-read">機器が返した生の値: {cur.raw}</span>
          </p>
          <fieldset class="pr-picks t4-picks" aria-label={`${cur.name}の value に入れる数`}>
            {cur.choices.map((n) => (
              <button key={n} type="button" class="pr-pick" onClick={() => pick(n)}>
                {n}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {v.points.length}点とも value に入れました。
            <small>{RAW_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="rv-fb">
        {prog.last ? rawFeedback(prog.last) : ""}
      </p>
      {shownPoint ? (
        <figure class="wo-json dr-json" data-testid="rv-json">
          <figcaption class="cap">
            見比べるための形（{shownPoint.name}）: 送るデータに raw を並べました
          </figcaption>
          {rawJson(v, shownPoint)}
          <p class="dr-product-note" data-testid="rv-recall">
            {RAW_RECALL}
          </p>
        </figure>
      ) : null}
    </div>
  );
}

function Touch({ s }: P) {
  const prog = rawProgress(s.variant, s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {RAW_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>value に入れた点</span>
        <span data-testid="rv-count">
          {prog.done.length} / {s.variant.points.length}
        </span>
      </div>
    </>
  );
}

defineDrill<RawVariant>({
  sim: "rawvalue",
  variants: RAW_VARIANTS,
  nextPreviewUnit: "4-2",
  vars: rawVars,
  Stage,
  Touch,
  sheetTouch: rawSheetTouch,
  sheetStage: rawSheetStage,
  touchGate: (s) =>
    rawProgress(s.variant, s.actions).finished
      ? { ok: true, hint: "全部の点を value に入れました" }
      : { ok: false, hint: "全部の点の value を選ぶと次へ進めます" },
});
