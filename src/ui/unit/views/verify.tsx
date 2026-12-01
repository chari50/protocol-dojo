import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  ASK_DEVICE,
  CHECK_FACTS,
  DEVICE,
  meterText,
  predictFacts,
  ROWS,
  readText,
  readValue,
  requestText,
  TASKS,
  VERIFY_DONE,
  VERIFY_VARIANTS,
  VERIFY_WORDS,
  type VerifyVariant,
  verifyFeedback,
  verifyProgress,
  verifySheetStage,
  verifySheetTouch,
  verifyVars,
} from "./verify-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";

/**
 * Unit 3-5 「表と現物が食い違ったら」: the learner picks a row of AHU-8's register list
 * (sim_action `row`), measures it (`measure`), says whether it agrees (`judge`) and reads the
 * neighbouring addresses (`neighbour`). Values come from src/engine/verify.ts.
 */

type P = DrillProps<VerifyVariant>;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <ul class="t4-rows">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad sl-scene">
      {step === 1 ? (
        <Facts
          caption={`${ASK_DEVICE.name} の資料と機器`}
          facts={predictFacts(s.variant)}
          testId="vf-predict"
        />
      ) : (
        <Facts caption="質問の空調機" facts={CHECK_FACTS} testId={step === 3 ? "vf-check" : "vf-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = verifyProgress(s.actions);
  const now = () => verifyProgress(drillState(log.all(), unitId, VERIFY_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) => emit({ type: "sim_action", variant_id: v.id, payload });
  const turn = (d: number) => act({ action: "row", to: (now().index + d + ROWS.length) % ROWS.length });
  const row = ROWS[prog.index] ?? ROWS[0];
  if (!row) return null;
  const measured = prog.measured.includes(row.key);
  const last = prog.last;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <table class="pl-list t4-list t4-dense" data-testid="vf-table">
        <caption>
          {DEVICE.name}（{DEVICE.host}:{DEVICE.port}）の資料と、読んだ値
        </caption>
        <thead>
          <tr>
            <th scope="col">点</th>
            <th scope="col">資料の番地</th>
            <th scope="col">読んだ値</th>
            <th scope="col">計器</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr
              key={r.key}
              class={`${r.key === row.key ? "now" : ""}${prog.judged.includes(r.key) ? " ok" : ""}`}
            >
              <th scope="row">{r.point}</th>
              <td>{r.doc}</td>
              <td>{readText(r)}</td>
              <td>{prog.measured.includes(r.key) ? meterText(r).split("（")[0] : "―"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div class="sl-ctl">
        <Knob
          label="くらべる点"
          prevLabel="前の点を選ぶ"
          nextLabel="次の点を選ぶ"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="vf-row">
            {row.point}
          </span>
        </Knob>
        <button class="btn solid" type="button" onClick={() => act({ action: "measure" })}>
          計器で測る
        </button>
      </div>
      {measured && (
        <>
          <fieldset class="sl-ctl pr-picks vf-judge" aria-label="読んだ値と計器">
            <button class="btn" type="button" onClick={() => act({ action: "judge", agrees: true })}>
              合う
            </button>
            <button class="btn" type="button" onClick={() => act({ action: "judge", agrees: false })}>
              合わない
            </button>
          </fieldset>
          <div class="sl-ctl">
            <button class="btn" type="button" onClick={() => act({ action: "neighbour", d: -1 })}>
              番地 {row.doc - 1} を読む
            </button>
            <button class="btn" type="button" onClick={() => act({ action: "neighbour", d: 1 })}>
              番地 {row.doc + 1} を読む
            </button>
          </div>
        </>
      )}
      {last?.kind === "neighbour" && (
        <div class={`sl-io ${readValue(last.address) === null ? "is-exc" : "is-ok"}`} data-testid="vf-io">
          <p>
            <span class="lab">要求</span>
            <span class="tx">{requestText(last.address)}</span>
          </p>
          <p>
            <span class="lab">返事</span>
            <span class="tx">
              {(() => {
                const val = readValue(last.address);
                return val === null ? `${DEVICE.short} から: 例外 02` : `${DEVICE.short} から: ${val}`;
              })()}
            </span>
          </p>
        </div>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="vf-fb">
        {last ? verifyFeedback(last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = verifyProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {VERIFY_WORDS.map(([dt, dd]) => (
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
          const on = prog.tasks[t.key];
          return (
            <li key={t.key} class={on ? "ok" : ""} data-task={t.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{t.label}</b>
                <span class="tx">{on ? t.doneText : "上の画面でためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {prog.done && (
        <p class="pr-done qv-done" data-testid="vf-done">
          <Icon name="check_circle-fill" />
          <span>{VERIFY_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<VerifyVariant>({
  sim: "verify",
  variants: VERIFY_VARIANTS,
  nextPreviewUnit: "3-6",
  vars: verifyVars,
  Stage,
  Touch,
  sheetTouch: verifySheetTouch,
  sheetStage: verifySheetStage,
  touchGate: (s) =>
    verifyProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
