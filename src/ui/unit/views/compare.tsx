import type { ReadWay } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  CHECK_ROWS,
  COMPARE_ALIASES,
  COMPARE_CARDS,
  COMPARE_DONE,
  COMPARE_VARIANTS,
  COMPARE_WORDS,
  type CompareVariant,
  cellCards,
  compareFeedback,
  compareProgress,
  compareSheetStage,
  compareSheetTouch,
  compareVars,
  ROW_LABEL,
  ROWS,
  WAY_HEAD,
  WAY_LABEL,
  WAYS,
} from "./compare-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./compare.css";

/**
 * Unit 2-4 「3つの読み方を並べる」: card by card, put what polling, COV and Trap do into a
 * 3 × 3 table (sim_action `place`). The table fills in the drawer as the cards are placed.
 */

type P = DrillProps<CompareVariant>;

function Scene({ v }: { v: CompareVariant }) {
  return (
    <div class="cm-scene" data-testid="cm-scene">
      <b>
        {v.device} の{v.point}
      </b>
      <ul>
        {v.premises.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad cm-pad">
        <Scene v={s.variant} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad cm-pad">
        <ul class="cm-rows" aria-label="確認の場面">
          {CHECK_ROWS.map(([a, b]) => (
            <li key={a}>
              <b>{a}</b>
              <span>{b}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad cm-pad">
      <Scene v={s.variant} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = compareProgress(s.actions);
  const cur = prog.current;
  const pick = (way: ReadWay) => {
    const now = compareProgress(drillState(log.all(), unitId, COMPARE_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "place", card: now.key, pick: way },
    });
  };
  return (
    <div class="wo-scene dr-pad cm-pad">
      {cur ? (
        <div class="pr-ask">
          <p class="cm-card" data-testid="cm-card">
            <small>
              {ROW_LABEL[cur.row]}（{COMPARE_CARDS.indexOf(cur) + 1}枚目）
            </small>
            <b>{cur.text}</b>
            <span>どの読み方の欄に入る？</span>
          </p>
          <fieldset class="pr-picks cm-picks" aria-label="置く列">
            {WAYS.map((w) => (
              <button key={w} type="button" class="pr-pick" onClick={() => pick(w)}>
                {WAY_LABEL[w]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {COMPARE_CARDS.length}枚とも、表に置きました。
            <small>{COMPARE_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="cm-fb">
        {prog.last ? compareFeedback(prog.last) : ""}
      </p>
    </div>
  );
}

function Table({ placed }: { placed: readonly string[] }) {
  return (
    <table class="cm-table" data-testid="cm-table">
      <caption>3つの読み方の比較表</caption>
      <thead>
        <tr>
          <th scope="col">
            <span class="vh">行</span>
          </th>
          {WAYS.map((w) => (
            <th key={w} scope="col">
              {WAY_HEAD[w]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {ROWS.map((r) => (
          <tr key={r}>
            <th scope="row">{ROW_LABEL[r]}</th>
            {WAYS.map((w) => {
              const cards = cellCards(placed, r, w);
              return (
                <td key={w} data-cell={`${r}-${w}`}>
                  {cards.length ? (
                    cards.map((c) => <span key={c.key}>{c.text}</span>)
                  ) : (
                    <span class="cm-empty">まだ空き</span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Touch({ s }: P) {
  const prog = compareProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {COMPARE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>表に置いたカード</span>
        <span data-testid="cm-count">
          {prog.placed.length} / {COMPARE_CARDS.length}
        </span>
      </div>
      <Table placed={prog.placed} />
      <details class="cm-alias">
        <summary>言い換えを開く</summary>
        <dl>
          {COMPARE_ALIASES.map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

defineDrill<CompareVariant>({
  sim: "compare",
  variants: COMPARE_VARIANTS,
  nextPreviewUnit: "2-5",
  vars: compareVars,
  Stage,
  Touch,
  sheetTouch: () => compareSheetTouch(),
  sheetStage: compareSheetStage,
  touchGate: (s) =>
    compareProgress(s.actions).done
      ? { ok: true, hint: "表を埋めました" }
      : { ok: false, hint: "全部のカードを表に置くと次へ進めます" },
});
