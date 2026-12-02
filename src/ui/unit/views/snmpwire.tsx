import { SNMP_VERSIONS, type SnmpVersion } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHANGED_WORD,
  CHECK_LINES,
  copiedLines,
  predictLines,
  SNMP_WIRE_DONE,
  SNMP_WIRE_PREMISE,
  SNMP_WIRE_PRODUCT,
  SNMP_WIRE_VARIANTS,
  SNMP_WIRE_WORDS,
  type SnmpWireVariant,
  snmpWireSheetStage,
  snmpWireSheetTouch,
  snmpWireTouch,
  snmpWireVars,
  TASKS,
  WORD_CHOICES,
  type WordChoice,
} from "./snmpwire-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";
import "./units-5-4-5-7.css";
import "./units-6-5-6-6.css";
import "./units-6-7-8-6.css";
import "./units-6-7-8-6-review";

/**
 * Unit 8-6 「SNMP の合言葉の守り方」: pick the SNMP version (sim_action `version`) and the word
 * (sim_action `word`), then copy one Get on the way (sim_action `copy`); what can be read comes from
 * src/engine/snmpwire.ts.
 */

type P = DrillProps<SnmpWireVariant>;

const VERSION_LABEL: Readonly<Record<SnmpVersion, string>> = { v2c: "v2c", v3: "v3（authPriv）" };
const WORD_LABEL: Readonly<Record<WordChoice, string>> = {
  public: "public",
  changed: `${CHANGED_WORD} に変える`,
};

function Lines({ lines, testId }: { lines: readonly string[]; testId: string }) {
  return (
    <ul class="t7-rows t7-tight" aria-label="場面" data-testid={testId}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={predictLines(s.variant)} testId="cw-predict" />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <Lines lines={CHECK_LINES} testId="cw-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <Lines lines={["GW-1 ─ 要求・返事 ─ UPS-1 ─ 通知 ─ 監視サーバー"]} testId="cw-term" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const t = snmpWireTouch(s.actions);
  const now = () => snmpWireTouch(drillState(log.all(), unitId, SNMP_WIRE_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const setVersion = (v: SnmpVersion) => now().version !== v && act({ action: "version", version: v });
  const setWord = (w: WordChoice) => now().word !== w && act({ action: "word", word: w });
  const lines = t.last ? copiedLines(t.last) : [];
  return (
    <div class="wo-scene dr-pad st-stage">
      <fieldset class="ob-ctl mq-two" aria-label="版">
        {SNMP_VERSIONS.map((v) => (
          <button
            key={v}
            type="button"
            class="rg-form"
            aria-pressed={t.version === v}
            onClick={() => setVersion(v)}
          >
            {VERSION_LABEL[v]}
          </button>
        ))}
      </fieldset>
      <fieldset class="ob-ctl mq-two" aria-label="合言葉（v2c のとき）">
        {WORD_CHOICES.map((w) => (
          <button
            key={w}
            type="button"
            class="rg-form"
            aria-pressed={t.word === w}
            onClick={() => setWord(w)}
          >
            {WORD_LABEL[w]}
          </button>
        ))}
      </fieldset>
      <div class="wo-pair mq-send">
        <button type="button" class="btn solid" onClick={() => act({ action: "copy" })}>
          Get を写す
        </button>
      </div>
      {t.last ? (
        <ul class="t7-rows t7-tight cw-pkt" data-testid="cw-result" aria-label="写したパケット">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p class="ob-state">版と合言葉を選び、「Get を写す」を押しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {lines.at(-1) ?? ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const t = snmpWireTouch(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SNMP_WIRE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">場面: {SNMP_WIRE_PREMISE}</p>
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
          <span>{SNMP_WIRE_DONE}</span>
        </p>
      )}
    </>
  );
}

function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>{SNMP_WIRE_PRODUCT}</span>
    </p>
  );
}

defineDrill<SnmpWireVariant>({
  sim: "snmpwire",
  variants: SNMP_WIRE_VARIANTS,
  nextPreviewUnit: "8-7",
  vars: snmpWireVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => snmpWireSheetTouch(),
  sheetStage: snmpWireSheetStage,
  touchGate: (s) =>
    snmpWireTouch(s.actions).all
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
