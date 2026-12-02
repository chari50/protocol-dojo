import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_FACTS,
  DEVICES,
  DIRECT,
  type Last,
  RANGES,
  requestText,
  SUBNET,
  TASKS,
  WHOIS_DONE,
  WHOIS_VARIANTS,
  WHOIS_WORDS,
  type WhoisVariant,
  whoisFeedback,
  whoisProgress,
  whoisSheetStage,
  whoisSheetTouch,
  whoisVars,
} from "./whois-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./theme23.css";

/**
 * Unit 3-6 「Who-Is とデバイスインスタンス」: the learner turns the device instance range
 * (sim_action `range`), sends a Who-Is (`whois`) or reads AHU-1 directly (`direct`). Who is
 * reached and who answers come from src/engine/whois.ts.
 */

type P = DrillProps<WhoisVariant>;

/** The subnet's devices; `last` marks who got the message and who answered. */
function Devices({ last, testId }: { last: Last | null; testId: string }) {
  const got = (name: string) =>
    last ? (last.kind === "whois" ? last.reached.includes(name) : last.got.includes(name)) : false;
  const answered = (name: string) =>
    last ? (last.kind === "whois" ? last.replies.includes(name) : last.got.includes(name)) : false;
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">サブネット {SUBNET} の BACnet の機器</figcaption>
      <ul class="sl-devs" aria-label="機器">
        {DEVICES.map((d) => (
          <li key={d.name} class={answered(d.name) ? "hit" : ""}>
            <b>{d.name}</b>
            <span>{d.instance}</span>
            {last && <span>{answered(d.name) ? "返事あり" : got(d.name) ? "着いた" : "着かない"}</span>}
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Facts({ testId }: { testId: string }) {
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">質問の建物</figcaption>
      <ul class="t4-rows">
        {CHECK_FACTS.map((f) => (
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
        <Devices last={null} testId="wh-predict" />
      ) : (
        <Facts testId={step === 3 ? "wh-check" : "wh-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = whoisProgress(s.actions);
  const now = () => whoisProgress(drillState(log.all(), unitId, WHOIS_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) => emit({ type: "sim_action", variant_id: v.id, payload });
  const turn = (d: number) => act({ action: "range", to: (now().step + d + RANGES.length) % RANGES.length });
  const range = RANGES[prog.step] ?? null;
  const last = prog.last;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <Devices last={last} testId="wh-devices" />
      <div class="sl-ctl">
        <Knob
          label="Who-Is の範囲"
          prevLabel="前の範囲にする"
          nextLabel="次の範囲にする"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="wh-range">
            {range ? `${range.low}〜${range.high}` : "範囲なし"}
          </span>
        </Knob>
        <button class="btn solid" type="button" onClick={() => act({ action: "whois" })}>
          Who-Is を送る
        </button>
      </div>
      <div class="sl-ctl">
        <button class="btn" type="button" onClick={() => act({ action: "direct" })}>
          {DIRECT.name} を直接読む
        </button>
      </div>
      {last && (
        <div class="sl-io is-ok" data-testid="wh-io">
          <p>
            <span class="lab">要求</span>
            <span class="tx">{requestText(last)}</span>
          </p>
        </div>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="wh-fb">
        {last ? whoisFeedback(last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = whoisProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words wh-words" aria-label="ことば">
        {WHOIS_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>
              {dt
                .split(/(?<=デバイス)(?=インスタンス)/)
                .flatMap((part, i) => (i ? [<wbr key={part} />, part] : [part]))}
            </dt>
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
        <p class="pr-done qv-done" data-testid="wh-done">
          <Icon name="check_circle-fill" />
          <span>{WHOIS_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<WhoisVariant>({
  sim: "whois",
  variants: WHOIS_VARIANTS,
  nextPreviewUnit: "3-7",
  vars: whoisVars,
  Stage,
  Touch,
  sheetTouch: whoisSheetTouch,
  sheetStage: whoisSheetStage,
  touchGate: (s) =>
    whoisProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
