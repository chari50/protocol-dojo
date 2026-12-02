import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  CHECK_FACTS,
  COUNTER_DONE,
  COUNTER_VARIANTS,
  COUNTER_WORDS,
  type CounterVariant,
  canReboot,
  counterSheetStage,
  counterSheetTouch,
  counterSim,
  counterVars,
  grouped,
  METER_LABEL,
  METERS,
  type MeterKey,
  PM9,
  PM9_MAX,
  predictFacts,
  rowNote,
  signedGrouped,
  TASKS,
  UPS1,
} from "./counter-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme246.css";
import "./units-4-7-4-8.css";

/**
 * Unit 4-8: the learner picks a value to watch (sim_action `meter`), advances it an hour
 * (`hour`) or across a restart of UPS-1 (`reboot`); differences and sysUpTime come from
 * src/engine/counter.ts.
 */

type P = DrillProps<CounterVariant>;

const SHOWN_ROWS = 4;

function Facts({ caption, facts, testId }: { caption: string; facts: readonly string[]; testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">{caption}</figcaption>
      <ul class="t4-rows bk-facts">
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
        <Facts caption="読む点" facts={predictFacts(s.variant)} testId="ct-predict" />
      ) : (
        <Facts caption="質問の点" facts={CHECK_FACTS} testId={step === 3 ? "ct-check" : "ct-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = counterSim(s.actions);
  const now = () => counterSim(drillState(log.all(), unitId, COUNTER_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const meter: MeterKey = sim.meter;
  const rows = meter === "pm9" ? sim.pm9 : sim.ups;
  const shown = rows.slice(-SHOWN_ROWS);
  const ups = meter === "ups";
  return (
    <div class="wo-scene dr-pad sl-scene">
      <fieldset class="fx-orders fx-two">
        <legend>見る値</legend>
        {METERS.map((k) => (
          <button
            key={k}
            type="button"
            class={`btn ${meter === k ? "solid" : ""}`}
            aria-pressed={meter === k}
            onClick={() => act({ action: "meter", to: k })}
          >
            {METER_LABEL[k]}
          </button>
        ))}
      </fieldset>
      <figure class="ct-table" data-testid="ct-table">
        <figcaption class="cap">
          {ups
            ? `${UPS1.name}（${UPS1.host}）の Counter32。起動すると 0 から数える`
            : `${PM9.name}（${PM9.host}）の電力量（kWh）。0〜${PM9_MAX} を数える`}
        </figcaption>
        <table>
          <thead>
            <tr>
              <th scope="col">時刻</th>
              <th scope="col">読んだ値</th>
              <th scope="col">前との差</th>
              {ups && <th scope="col">sysUpTime</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.time} class={i === shown.length - 1 && r.diff !== null ? "hot" : ""}>
                <td>{r.time}</td>
                <td>{grouped(r.value)}</td>
                <td class={r.diff !== null && r.diff < 0 ? "neg" : ""}>
                  {r.diff === null ? "—" : signedGrouped(r.diff)}
                </td>
                {ups && <td>{grouped(r.uptime ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
      <div class={`ct-ctl ${ups ? "two" : ""}`}>
        <button type="button" class="btn" onClick={() => act({ action: "hour", meter: now().meter })}>
          1時間進める
        </button>
        {ups && (
          <button
            type="button"
            class="btn"
            disabled={!canReboot(sim)}
            onClick={() => act({ action: "reboot" })}
          >
            再起動をはさんで1時間進める
          </button>
        )}
      </div>
      <p class="pr-fb" aria-live="polite" data-testid="ct-fb">
        {ups && !canReboot(sim) && !sim.tasks.upswrap ? "再起動は、UPS-1 を一周させたあとで選べます。" : ""}
        {rowNote(meter, rows)}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = counterSim(s.actions);
  const n = TASKS.filter((t) => sim.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {COUNTER_WORDS.map(([dt, dd]) => (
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
                <span class="tx">{on ? t.doneText : "上の画面でためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done && (
        <p class="pr-done qv-done" data-testid="ct-done">
          <Icon name="check_circle-fill" />
          <span>{COUNTER_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product sends and how it notices a restart. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、読んだ値に scale を掛けて offset
        を足した数をそのまま送り、前の回との差は出しません。差はクラウドで出します。gateway.yaml の
        health.device_clock_check_s を書くと、SNMP の機器の sysUpTime.0
        を読み、前の回より小さければ「再起動した」とログと監査の記録に残します（sysUpTime
        自身が一周したときは除きます）。送る値は直しません。
      </span>
    </p>
  );
}

defineDrill<CounterVariant>({
  sim: "counter",
  variants: COUNTER_VARIANTS,
  nextPreviewUnit: "5-1",
  vars: counterVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => counterSheetTouch(),
  sheetStage: counterSheetStage,
  touchGate: (s) =>
    counterSim(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
