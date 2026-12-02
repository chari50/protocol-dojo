import { type Peer, SEC_POLICIES, type SecPolicy } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_LINES,
  MODE_NONE_NOTE,
  OPC_DONE,
  OPC_PREMISE,
  OPC_PRODUCT,
  OPC_TERM_MAP,
  OPC_VARIANTS,
  OPC_WORDS,
  type OpcVariant,
  opcSheetStage,
  opcSheetTouch,
  opcTouch,
  opcVars,
  PEER_LABEL,
  PREDICT_HEAD,
  PREDICT_WORDS,
  pairCells,
  predictCounts,
  readLines,
  TASKS,
  TERM_LINES,
  TOUCH_MODES,
  type TouchMode,
} from "./opcsec-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-7-7-8-8.css";

/**
 * Unit 8-8 「OPC UA の証明書」: pick the policy (sim_action `policy`), the mode (`mode`) and who
 * answers (`peer`), then read once (`read`); what is readable, noticed and accepted comes from
 * src/engine/opcsec.ts.
 */

type P = DrillProps<OpcVariant>;

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="t7-rows t7-tight" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

/** 予想: the offered pairs as one compact table, so the whole figure fits above the drawer at 390px. */
function PredictFigure({ v }: { v: OpcVariant }) {
  return (
    <div class="t7-recs oc-recs" data-testid="oc-predict">
      <table>
        <caption>{PREDICT_HEAD}</caption>
        <tbody>
          {predictCounts(v).pairs.map((pair) => {
            const [a, b] = pairCells(pair);
            return (
              <tr key={`${a}/${b}`}>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="oc-words">{PREDICT_WORDS}</p>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <PredictFigure v={s.variant} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="oc-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={TERM_LINES} testId="oc-term" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const t = opcTouch(s.actions);
  const now = () => opcTouch(drillState(log.all(), unitId, OPC_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const setPolicy = (x: SecPolicy) => now().policy !== x && act({ action: "policy", policy: x });
  const setMode = (x: TouchMode) => now().mode !== x && act({ action: "mode", mode: x });
  const setPeer = (x: Peer) => now().peer !== x && act({ action: "peer", peer: x });
  const lines = t.last ? readLines(t.last) : [];
  const none = t.policy === "None";
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl oc-policy" aria-label="暗号の方式">
        {SEC_POLICIES.map((x) => (
          <button
            key={x}
            type="button"
            class="rg-form"
            aria-pressed={t.policy === x}
            onClick={() => setPolicy(x)}
          >
            {x}
          </button>
        ))}
      </fieldset>
      {none && <p class="ob-state oc-none">{MODE_NONE_NOTE}</p>}
      <fieldset class="ob-ctl oc-two" aria-label="守り方">
        {TOUCH_MODES.map((x) => (
          <button
            key={x}
            type="button"
            class="rg-form"
            aria-pressed={!none && t.mode === x}
            disabled={none}
            onClick={() => setMode(x)}
          >
            {x}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl oc-two" aria-label="相手">
        {(["real", "rogue"] as const).map((x) => (
          <button
            key={x}
            type="button"
            class="rg-form"
            aria-pressed={t.peer === x}
            onClick={() => setPeer(x)}
          >
            {PEER_LABEL[x]}
          </button>
        ))}
      </fieldset>
      <div class="wo-pair oc-read">
        <button type="button" class="btn solid" onClick={() => act({ action: "read" })}>
          1回読む
        </button>
      </div>
      {t.last ? (
        <ul class="t7-rows t7-tight" data-testid="oc-result" aria-label="読んだ結果">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p class="ob-state">方式・守り方・相手を選び、「1回読む」を押しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {lines[0] ?? ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const t = opcTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {OPC_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {OPC_PREMISE}</p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {t.done.length} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((task) => {
          const on = t.done.includes(task.id);
          return (
            <li key={task.id} class={on ? "ok" : ""} data-task={task.id}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{task.title}</b>
              </span>
            </li>
          );
        })}
      </ol>
      {t.all && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{OPC_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <>
      <p class="sf-product oc-map">
        <Icon name="menu_book" />
        <span>{OPC_TERM_MAP}</span>
      </p>
      <p class="sf-product">
        <Icon name="verified_user" />
        <span>{OPC_PRODUCT}</span>
      </p>
    </>
  );
}

defineDrill<OpcVariant>({
  sim: "opcsec",
  variants: OPC_VARIANTS,
  // The last unit of the course (8-7 comes before it): no preview; the home then offers the review.
  nextPreviewUnit: "",
  vars: opcVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => opcSheetTouch(),
  sheetStage: opcSheetStage,
  touchGate: (s) =>
    opcTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
