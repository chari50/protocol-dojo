import { DIAG_STAGE_LABELS, DIAG_STAGES, type DiagStage, stageNumber } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  CHECK_ROWS,
  DIAG_DONE,
  DIAG_SCENES,
  DIAG_VARIANTS,
  DIAG_WORDS,
  type DiagVariant,
  diagProgress,
  diagSheetTouch,
  diagVars,
  PORT,
  PREDICT_DEVICE,
  predictRows,
  sceneRows,
  sceneTitle,
  stageFeedback,
} from "./diag-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./val.css";

/**
 * Unit 5-5 「値が来ないときの切り分け」: five scenes of a Modbus-TCP meter that sends no
 * values; for each, the learner reads the gateway's device row, the audit log line and the
 * ping / port 502 results, and picks the stage the read stops at (sim_action `stage`).
 */

type P = DrillProps<DiagVariant>;

function Rows({
  rows,
  caption,
  testId,
}: {
  rows: readonly [string, string][];
  caption: string;
  testId?: string;
}) {
  return (
    <figure class="ts-times dg-rows" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <dl>
        {rows.map(([k, t]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{t}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

function Ladder() {
  return (
    <ol class="dg-ladder" aria-label="4つの段">
      {DIAG_STAGES.map((s) => (
        <li key={s}>
          <b>{stageNumber(s)}</b>
          <span>{DIAG_STAGE_LABELS[s]}</span>
        </li>
      ))}
    </ol>
  );
}

const deviceCaption = `${PREDICT_DEVICE.device}（Modbus-TCP、${PREDICT_DEVICE.host}:${PORT}）`;

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad">
        <Rows rows={predictRows(v)} caption={deviceCaption} testId="dg-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad">
        <Rows rows={CHECK_ROWS} caption={deviceCaption} testId="dg-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <Ladder />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = diagProgress(s.actions);
  const pick = (stage: DiagStage) => {
    const c = diagProgress(drillState(log.all(), unitId, DIAG_VARIANTS, "").actions).current;
    if (!c) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "stage", scene: c.key, pick: stage } });
  };
  const c = prog.current;
  const i = c ? DIAG_SCENES.indexOf(c) : -1;
  return (
    <div class="wo-scene dr-pad">
      {c ? (
        <div class="pr-ask">
          <Rows rows={sceneRows(c)} caption={sceneTitle(c, i)} testId="dg-scene" />
          <p class="dg-ask">どの段で止まっていそう？</p>
          <fieldset class="pr-picks dg-picks" aria-label={`${c.device}が止まっていそうな段`}>
            {DIAG_STAGES.map((st) => (
              <button key={st} type="button" class="pr-pick" onClick={() => pick(st)}>
                {stageNumber(st)}. {DIAG_STAGE_LABELS[st]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <Ladder />
      )}
      <p class="pr-fb" aria-live="polite" data-testid="dg-fb">
        {prog.last ? stageFeedback(prog.last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = diagProgress(s.actions);
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {DIAG_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {prog.sorted.length} / {DIAG_SCENES.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {DIAG_SCENES.map((c, i) => {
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
                <b>
                  場面{i + 1} {c.device}
                </b>
                <span class="tx">
                  {on ? "止まっていそうな段を見つけました。" : "上のカードで選びましょう。"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {prog.done && (
        <p class="pr-done qv-done" data-testid="dg-done">
          <Icon name="check_circle-fill" />
          <span>{DIAG_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<DiagVariant>({
  sim: "diag",
  variants: DIAG_VARIANTS,
  nextPreviewUnit: "5-6",
  vars: diagVars,
  Stage,
  Touch,
  sheetTouch: diagSheetTouch,
  touchGate: (s) =>
    diagProgress(s.actions).done
      ? { ok: true, hint: `${DIAG_SCENES.length}つの場面で、止まっていそうな段を見つけました` }
      : { ok: false, hint: `${DIAG_SCENES.length}つの場面で、止まっていそうな段を選ぶと次へ進めます` },
});
