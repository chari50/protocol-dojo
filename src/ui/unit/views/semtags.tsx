import { SEM_PREDICT_POINTS, SEM_TOUCH_POINTS } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_LINES,
  type How,
  MARKER_SEARCH,
  MARKER_SETS,
  type MarkerSet,
  NAME_TEXT,
  PREDICT_CAPTION,
  SEARCH_RULE,
  SEM_DONE,
  SEM_PREMISE,
  SEM_PRODUCT,
  SEM_TERM_NOTE,
  SEM_VARIANTS,
  SEM_WORDS,
  type SemVariant,
  searchLines,
  semSheetStage,
  semSheetTouch,
  semTouch,
  semVars,
  TASKS,
  TERM_LINES,
} from "./semtags-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";
import "./theme7.css";
import "./units-7-7-8-8.css";

/**
 * Unit 7-7 「名前で探すか、印で探すか」: give markers to points of two buildings (sim_action `tag`)
 * and search them by name or by markers (sim_action `search`); what is picked comes from
 * src/engine/semtags.ts.
 */

type P = DrillProps<SemVariant>;

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="t7-rows t7-tight" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function PredictFigure() {
  return (
    <div class="t7-recs smt-recs" data-testid="smt-predict">
      <p class="smt-rule">{SEARCH_RULE}</p>
      <table>
        <caption>{PREDICT_CAPTION}</caption>
        <tbody>
          {SEM_PREDICT_POINTS.map((p) => (
            <tr key={p.name}>
              <td>
                {p.site} {p.name}
              </td>
              <td>{p.markers.join(" ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <PredictFigure />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="smt-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={TERM_LINES} testId="smt-term" />
    </div>
  );
}

const SEARCH_LABEL: Readonly<Record<How, string>> = {
  name: `名前に ${NAME_TEXT} を含む点を探す`,
  markers: MARKER_SEARCH,
};

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const t = semTouch(s.actions);
  const now = () => semTouch(drillState(log.all(), unitId, SEM_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const tag = (point: string, set: MarkerSet) =>
    act({ action: "tag", point, set: now().tags[point] === set ? null : set });
  const lines = t.last ? searchLines(t.last.how, t.last.tags) : [];
  return (
    <div class="wo-scene dr-pad st-stage">
      <ul class="smt-points" aria-label="点の一覧">
        {SEM_TOUCH_POINTS.map((p) => (
          <li key={p.name}>
            <div class="smt-head">
              <b>
                {p.site} {p.name}
              </b>
              <span>説明: {p.about}</span>
            </div>
            <fieldset class="ob-ctl smt-two" aria-label={`${p.name} の印`}>
              {MARKER_SETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  class="rg-form"
                  aria-pressed={t.tags[p.name] === m}
                  onClick={() => tag(p.name, m)}
                >
                  {m}
                </button>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
      <fieldset class="ob-ctl smt-search" aria-label="探し方">
        {(["name", "markers"] as const).map((h) => (
          <button key={h} type="button" class="btn" onClick={() => act({ action: "search", how: h })}>
            {SEARCH_LABEL[h]}
          </button>
        ))}
      </fieldset>
      {t.last ? (
        <ul class="t7-rows t7-tight smt-result" data-testid="smt-result" aria-label="探した結果">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p class="ob-state">印を付けたり外したりして、下のボタンで探しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {lines[0] ?? ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const t = semTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SEM_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {SEM_PREMISE}</p>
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
          <span>{SEM_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <>
      <p class="sf-product smt-map">
        <Icon name="menu_book" />
        <span>{SEM_TERM_NOTE}</span>
      </p>
      <p class="sf-product">
        <Icon name="verified_user" />
        <span>{SEM_PRODUCT}</span>
      </p>
    </>
  );
}

defineDrill<SemVariant>({
  sim: "semtags",
  variants: SEM_VARIANTS,
  nextPreviewUnit: "8-1",
  vars: semVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => semSheetTouch(),
  sheetStage: semSheetStage,
  touchGate: (s) =>
    semTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
