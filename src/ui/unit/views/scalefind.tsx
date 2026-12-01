import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  cardOf,
  checkRows,
  KIND_LABEL,
  SCALE_VARIANTS,
  SCALE_WORDS,
  type ScaleCard,
  type ScaleVariant,
  STEPS,
  scaleDone,
  scaleFeedback,
  scaleProgress,
  scaleSheetStage,
  scaleSheetTouch,
  scaleVars,
} from "./scalefind-variants";
import "./intro.css";
import "./theme4.css";

/**
 * Unit 4-2 「計器と比べて直し方を確かめる」: one point at a time, try ×1・×0.1・×0.01 until the value agrees
 * with a handheld meter. Each try is a sim_action `scale`.
 */

type P = DrillProps<ScaleVariant>;

function Readings({ c }: { c: ScaleCard }) {
  return (
    <>
      <dl class="t4-meter">
        <div>
          <dt>ゲートウェイが読んだ数（生の値）</dt>
          <dd>{c.read}</dd>
        </div>
        <div>
          <dt>{c.meterName}</dt>
          <dd>
            {c.meter}
            {c.unitLabel}
          </dd>
        </div>
      </dl>
      <p class="t4-tol">
        合うとみなす差: ±{c.tolerance}
        {c.unitLabel}
      </p>
    </>
  );
}

/** Short type names so the 確認 figure fits above the drawer at 320–390px. */
const SHORT_KIND: Record<ScaleCard["kind"], string> = { int: "整数", float: "float32" };

function CheckList() {
  return (
    <table class="t4-list t4-dense">
      <caption>冷凍機 R-3 のレジスタ表と、読んだ数</caption>
      <thead>
        <tr>
          <th scope="col">点</th>
          <th scope="col">型・倍率</th>
          <th scope="col">読んだ数</th>
          <th scope="col">携帯温度計</th>
        </tr>
      </thead>
      <tbody>
        {checkRows().map(({ card, listScale }) => (
          <tr key={card.key}>
            <th scope="row">{card.name}</th>
            <td>
              {SHORT_KIND[card.kind]} {listScale}
            </td>
            <td class="num">{card.read}</td>
            <td class="num">
              {card.meter}
              {card.unitLabel}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1) {
    const c = cardOf(v, v.ask);
    return (
      <div class="wo-scene dr-pad t4-scene">
        <p class="t4-ask">
          {v.device}
          <b>
            {c.name}（{KIND_LABEL[c.kind]}）
          </b>
        </p>
        <Readings c={c} />
      </div>
    );
  }
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad t4-scene">
      <CheckList />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = scaleProgress(v, s.actions);
  const cur = prog.current;
  const tryScale = (scale: number) => {
    const now = scaleProgress(v, drillState(log.all(), unitId, SCALE_VARIANTS, "").actions).current;
    if (!now) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "scale", card: now.key, scale } });
  };
  return (
    <div class="wo-scene dr-pad pr-scene">
      <ul class="pr-tiles t4-tiles" aria-label="合わせる点">
        {v.cards.map((c) => {
          const on = prog.done.includes(c.key);
          return (
            <li key={c.key} class={`${on ? "ok" : ""}${cur?.key === c.key ? " now" : ""}`} data-card={c.key}>
              <b>{c.name}</b>
              <span class="pr-proto">{on ? `×${c.right}` : "？"}</span>
            </li>
          );
        })}
      </ul>
      {cur ? (
        <div class="pr-ask">
          <div class="t4-card" data-testid="sf-card">
            <small>{v.device}</small>
            <b>
              {cur.name}（{KIND_LABEL[cur.kind]}）
            </b>
            <Readings c={cur} />
          </div>
          <fieldset class="pr-picks t4-picks" aria-label={`${cur.name}に掛ける倍率`}>
            {STEPS.map((n) => (
              <button key={n} type="button" class="pr-pick" onClick={() => tryScale(n)}>
                ×{n}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {v.cards.length}点とも、計器と合う倍率が見つかりました。
            <small>{scaleDone(v)}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="sf-fb">
        {prog.last ? scaleFeedback(prog.last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = scaleProgress(s.variant, s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SCALE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>倍率を見つけた点</span>
        <span data-testid="sf-count">
          {prog.done.length} / {s.variant.cards.length}
        </span>
      </div>
    </>
  );
}

defineDrill<ScaleVariant>({
  sim: "scalefind",
  variants: SCALE_VARIANTS,
  nextPreviewUnit: "4-3",
  vars: scaleVars,
  Stage,
  Touch,
  sheetTouch: scaleSheetTouch,
  sheetStage: scaleSheetStage,
  touchGate: (s) =>
    scaleProgress(s.variant, s.actions).finished
      ? { ok: true, hint: "全部の点で倍率が見つかりました" }
      : { ok: false, hint: "全部の点で計器と合う倍率を見つけると次へ進めます" },
});
