import { clock9 } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { type DrillProps, defineDrill } from "./drill/drill";
import {
  CHECK_FACTS,
  predictFacts,
  RENEWS,
  RESUB_DONE,
  RESUB_PRODUCT,
  RESUB_VARIANTS,
  RESUB_WORDS,
  type ResubVariant,
  resubNote,
  resubSheetStage,
  resubSheetTouch,
  resubSim,
  resubVars,
  TASKS,
  TOUCH_CHANGES,
  TOUCH_END,
  TOUCH_RESTART,
  taskDone,
  touchRun,
} from "./resub-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-2-7-2-8.css";

/**
 * Unit 2-8: the learner picks how often the gateway subscribes again (sim_action `renew`) and
 * whether the controller restarts at 9:28 (`restart`); the timeline comes from
 * src/engine/resub.ts.
 */

type P = DrillProps<ResubVariant>;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="nt-facts" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <ul class="t7-rows t7-tight">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  return (
    <div class="wo-scene dr-pad hs-scene">
      {step === 1 ? (
        <Facts caption="場面" facts={predictFacts(s.variant)} testId="rs-predict" />
      ) : (
        <Facts caption="質問の場面" facts={CHECK_FACTS} testId={step === 3 ? "rs-check" : "rs-term"} />
      )}
    </div>
  );
}

/** The legend under the timeline (visible, not only for screen readers). */
const LEGEND = [
  "購読の段 ●: 購読した時刻　×: 再起動",
  "変化の段 |: 還気温度が変わった時刻",
  "通知の段 ●: 届いた通知　○: 購読した直後の通知　×: 届かなかった変化",
] as const;

const X0 = 46;
const W = 246;
const x = (min: number) => X0 + (min / TOUCH_END) * W;
const LANES = [
  { y: 16, label: "購読" },
  { y: 40, label: "変化" },
  { y: 64, label: "通知" },
] as const;

function Timeline({ renew, restart }: { renew: number; restart: boolean }) {
  const run = touchRun(renew, restart);
  const [sub, chg, note] = LANES;
  return (
    <figure class="rs-line" data-testid="rs-line">
      <svg viewBox="0 0 300 92" role="img" aria-label={resubNote(renew, restart)}>
        {run.silence && (
          <rect
            class="rs-gap"
            x={x(run.silence.from)}
            y={4}
            width={x(run.silence.to) - x(run.silence.from)}
            height={72}
          />
        )}
        {LANES.map((l) => (
          <g key={l.label}>
            <text class="rs-lane" x={2} y={l.y + 4}>
              {l.label}
            </text>
            <line class="rs-rule" x1={X0} x2={X0 + W} y1={l.y} y2={l.y} />
          </g>
        ))}
        {run.subscribes.map((t) => (
          <g key={`s${t}`}>
            <circle class="rs-sub" cx={x(t)} cy={sub.y} r={4.5} />
            <circle class="rs-first" cx={x(t)} cy={note.y} r={4} />
          </g>
        ))}
        {run.silence && (
          <g>
            <line
              class="rs-restart"
              x1={x(run.silence.from) - 4}
              x2={x(run.silence.from) + 4}
              y1={sub.y - 4}
              y2={sub.y + 4}
            />
            <line
              class="rs-restart"
              x1={x(run.silence.from) - 4}
              x2={x(run.silence.from) + 4}
              y1={sub.y + 4}
              y2={sub.y - 4}
            />
          </g>
        )}
        {TOUCH_CHANGES.map((t) => (
          <line key={`c${t}`} class="rs-change" x1={x(t)} x2={x(t)} y1={chg.y - 6} y2={chg.y + 6} />
        ))}
        {run.notified.map((t) => (
          <circle key={`n${t}`} class="rs-note" cx={x(t)} cy={note.y} r={3.5} />
        ))}
        {run.missed.map((t) => (
          <g key={`m${t}`}>
            <line class="rs-miss" x1={x(t) - 3} x2={x(t) + 3} y1={note.y - 3} y2={note.y + 3} />
            <line class="rs-miss" x1={x(t) - 3} x2={x(t) + 3} y1={note.y + 3} y2={note.y - 3} />
          </g>
        ))}
        {[0, 30, 60, 90, TOUCH_END].map((t) => (
          <text
            key={`a${t}`}
            class="rs-axis"
            x={t === TOUCH_END ? x(t) + 6 : x(t)}
            y={88}
            text-anchor={t === TOUCH_END ? "end" : "middle"}
          >
            {clock9(t)}
          </text>
        ))}
      </svg>
      <figcaption class="rs-legend" data-testid="rs-legend">
        {LEGEND.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </figcaption>
    </figure>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const sim = resubSim(s.actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  return (
    <div class="wo-scene dr-pad nt-stage">
      <fieldset class="ob-ctl nt-two" aria-label="購読し直す間隔">
        {RENEWS.map((r) => (
          <button
            key={r}
            type="button"
            class="rg-form"
            aria-pressed={sim.renew === r}
            onClick={() => sim.renew !== r && act({ action: "renew", to: r })}
          >
            {r}分ごと
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl nt-two" aria-label="制御盤の再起動">
        {[false, true].map((on) => (
          <button
            key={String(on)}
            type="button"
            class="rg-form"
            aria-pressed={sim.restart === on}
            onClick={() => sim.restart !== on && act({ action: "restart", to: on })}
          >
            {on ? `${clock9(TOUCH_RESTART)} に再起動` : "再起動なし"}
          </button>
        ))}
      </fieldset>
      <Timeline renew={sim.renew} restart={sim.restart} />
      <p class="pr-fb nt-fb" aria-live="polite" data-testid="rs-fb">
        {resubNote(sim.renew, sim.restart)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = resubSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {RESUB_WORDS.map(([dt, dd]) => (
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
                <span class="tx">{on ? taskDone(t.key) : "上の画面でためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done && (
        <p class="pr-done" data-testid="rs-done">
          <Icon name="check_circle-fill" />
          <span>{RESUB_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: the product subscribes to nothing and reads on its own interval. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{RESUB_PRODUCT}</span>
    </p>
  );
}

defineDrill<ResubVariant>({
  sim: "resub",
  variants: RESUB_VARIANTS,
  nextPreviewUnit: "3-1",
  vars: resubVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => resubSheetTouch(),
  sheetStage: resubSheetStage,
  touchGate: (s) =>
    resubSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
