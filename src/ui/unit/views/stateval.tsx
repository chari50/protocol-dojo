import { stateNumbers, stateText } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  askCard,
  checkCards,
  choicesOf,
  STATE_CARDS,
  STATE_DONE,
  STATE_VARIANTS,
  STATE_WORDS,
  type StateCard,
  type StateVariant,
  stateFeedback,
  stateProgress,
  stateSheetStage,
  stateSheetTouch,
  stateVars,
  whereText,
} from "./stateval-variants";
import "./intro.css";
import "./theme4.css";

/**
 * Unit 4-3 「状態の値」: one point at a time, turn the number that came back into words
 * with the device's table. Each pick is a sim_action `state`.
 */

type P = DrillProps<StateVariant>;

function Table({ c, label }: { c: StateCard; label: string }) {
  return (
    <ul class="t4-map" aria-label={label}>
      {stateNumbers(c.table).map((n) => (
        <li key={n}>
          <b>{n}</b>
          {stateText(c.table, n)}
        </li>
      ))}
    </ul>
  );
}

function PointCard({ c, testId }: { c: StateCard; testId?: string }) {
  return (
    <div class="t4-card" data-testid={testId}>
      <small>
        {c.device}・{whereText(c)}
      </small>
      <b>{c.name}</b>
      <span class="t4-read">返ってきた数: {c.value}</span>
      <Table c={c} label={`${c.device} の${c.name}の対応表`} />
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad t4-scene">
        <PointCard c={askCard(s.variant)} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad t4-scene">
      <ul class="t4-rows" aria-label="3点の対応表">
        {checkCards().map((c) => (
          <li key={c.key}>
            <span>
              <b>
                {c.device} {c.name}
              </b>
              （{whereText(c)}）
            </span>
            <Table c={c} label={`${c.device} の${c.name}の対応表`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = stateProgress(s.actions);
  const cur = prog.current;
  const pick = (word: string) => {
    const now = stateProgress(drillState(log.all(), unitId, STATE_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "state", card: now.key, pick: word },
    });
  };
  return (
    <div class="wo-scene dr-pad pr-scene">
      {cur ? (
        <div class="pr-ask">
          <PointCard c={cur} testId="st-card" />
          <fieldset class="pr-picks t4-picks t4-words" aria-label={`${cur.name}の ${cur.value} の意味`}>
            {choicesOf(cur).map((w) => (
              <button key={w} type="button" class="pr-pick" onClick={() => pick(w)}>
                {w}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {STATE_CARDS.length}点とも、数を文字に直しました。
            <small>{STATE_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="st-fb">
        {prog.last ? stateFeedback(prog.last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = stateProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {STATE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>文字に直した点</span>
        <span data-testid="st-count">
          {prog.done.length} / {STATE_CARDS.length}
        </span>
      </div>
    </>
  );
}

defineDrill<StateVariant>({
  sim: "stateval",
  variants: STATE_VARIANTS,
  nextPreviewUnit: "4-4",
  vars: stateVars,
  Stage,
  Touch,
  sheetTouch: () => stateSheetTouch(),
  sheetStage: stateSheetStage,
  touchGate: (s) =>
    stateProgress(s.actions).finished
      ? { ok: true, hint: "全部の点を文字に直しました" }
      : { ok: false, hint: "全部の点を文字に直すと次へ進めます" },
});
