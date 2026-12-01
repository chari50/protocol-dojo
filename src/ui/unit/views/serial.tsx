import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CONVERTER,
  LINE_METERS,
  type Meter,
  PORT,
  readFeedback,
  replyText,
  requestText,
  roundFeedback,
  roundRows,
  SERIAL_DONE,
  SERIAL_VARIANTS,
  SERIAL_WORDS,
  type SerialVariant,
  SWITCHABLE,
  serialProgress,
  serialSheetStage,
  serialSheetTouch,
  serialVars,
  TASKS,
  UNIT_MAX,
  UNIT_MIN,
} from "./serial-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";

/**
 * Unit 3-4 「変換器の先の電力量計を読み分ける」: three meters on the RS-485 line behind CV-1.
 * The learner turns the unit identifier and reads (sim_actions `unit`, `read`), switches
 * PM-22 off (`power`) and reads the three in turn (`round`). Replies come from
 * src/engine/serial.ts.
 */

type P = DrillProps<SerialVariant>;

/** The wiring: the converter's line (with the meter that answered lit), and meters on the LAN. */
function Wiring({
  meters,
  hit,
  off = false,
  bare = false,
  testId,
}: {
  meters: readonly Meter[];
  hit?: string | null;
  off?: boolean;
  /** The 予想: no IP addresses or station numbers (the question asks how many IP addresses). */
  bare?: boolean;
  testId: string;
}) {
  const behind = meters.filter((m) => m.unitId !== undefined);
  const onLan = meters.filter((m) => m.host);
  return (
    <figure class="sl-line" data-testid={testId}>
      <figcaption class="cap">電力量計のつながり</figcaption>
      {behind.length > 0 && (
        <>
          <p class="sl-hop">
            <span>ゲートウェイ</span>
            <span class="arw">→ LAN →</span>
            <span>{bare ? CONVERTER.name : `${CONVERTER.name} ${CONVERTER.host}:${PORT}`}</span>
            <span class="arw">→ RS-485 の線</span>
          </p>
          <ul class="sl-devs" aria-label="線の先の電力量計">
            {behind.map((m) => {
              const isOff = off && m.short === SWITCHABLE;
              return (
                <li key={m.short} class={`${hit === m.short ? "hit" : ""}${isOff ? " off" : ""}`}>
                  <b>{m.short}</b>
                  {!bare && <span>局番 {m.unitId}</span>}
                  {isOff && <span>電源オフ</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {onLan.length > 0 && (
        <>
          <p class={`sl-hop${behind.length ? " sl-direct" : ""}`}>
            <span>ゲートウェイ</span>
            <span class="arw">→ LAN（直接）</span>
          </p>
          <ul class="sl-devs" aria-label="LAN に直接つながる電力量計">
            {onLan.map((m) => (
              <li key={m.short}>
                <b>{m.short}</b>
                <span>{bare ? "Modbus-TCP" : `${m.host}:${PORT}`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <Wiring
        meters={step === 1 ? s.variant.meters : LINE_METERS}
        bare={step === 1}
        testId={step === 1 ? "sl-predict" : step === 3 ? "sl-check" : "sl-term"}
      />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = serialProgress(s.actions);
  const now = () => serialProgress(drillState(log.all(), unitId, SERIAL_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) => emit({ type: "sim_action", variant_id: v.id, payload });
  const turn = (d: number) => {
    const u = now().unit;
    const to = u + d > UNIT_MAX ? UNIT_MIN : u + d < UNIT_MIN ? UNIT_MAX : u + d;
    act({ action: "unit", to });
  };
  const last = prog.last;
  const hit = last?.reply.kind === "value" ? last.reply.device : null;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <Wiring meters={LINE_METERS} hit={hit} off={prog.off} testId="sl-wiring" />
      <div class="sl-ctl">
        <Knob
          label="ユニットID"
          prevLabel="ユニットIDを1つ下げる"
          nextLabel="ユニットIDを1つ上げる"
          onPrev={() => turn(-1)}
          onNext={() => turn(1)}
        >
          <span class="lcd sl-unit" data-testid="sl-unit">
            ユニットID {prog.unit}
          </span>
        </Knob>
        <button class="btn solid" type="button" onClick={() => act({ action: "read" })}>
          読む
        </button>
      </div>
      <div class="sl-ctl">
        <button
          class="btn"
          type="button"
          aria-pressed={prog.off}
          onClick={() => act({ action: "power", off: !now().off })}
        >
          {prog.off ? `${SWITCHABLE} の電源を入れる` : `${SWITCHABLE} の電源を切る`}
        </button>
        <button class="btn" type="button" onClick={() => act({ action: "round" })}>
          3台を順に読む
        </button>
      </div>
      {last && (
        <div class={`sl-io ${last.reply.kind === "value" ? "is-ok" : "is-exc"}`} data-testid="sl-io">
          <p>
            <span class="lab">要求</span>
            <span class="tx">{requestText(last.unit)}</span>
          </p>
          <p>
            <span class="lab">返事</span>
            <span class="tx">{replyText(last)}</span>
          </p>
        </div>
      )}
      {prog.round && (
        <figure class="ts-times sl-rows" data-testid="sl-round">
          <figcaption class="cap">3台を順に読んだ結果（{`${CONVERTER.host}:${PORT}`}、1つずつ）</figcaption>
          <dl>
            {roundRows(prog.round.off).map(([n, t]) => (
              <div key={n} class={t === "返事あり" ? "" : "hot"}>
                <dt>{n}</dt>
                <dd>{t}</dd>
              </div>
            ))}
          </dl>
        </figure>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="sl-fb">
        {last ? readFeedback(last) : prog.round ? roundFeedback(prog.round.off) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = serialProgress(s.actions);
  const n = TASKS.filter((t) => prog.tasks[t.key]).length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {SERIAL_WORDS.map(([dt, dd]) => (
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
        <p class="pr-done qv-done" data-testid="sl-done">
          <Icon name="check_circle-fill" />
          <span>{SERIAL_DONE}</span>
        </p>
      )}
    </>
  );
}

defineDrill<SerialVariant>({
  sim: "serial",
  variants: SERIAL_VARIANTS,
  nextPreviewUnit: "4-1",
  vars: serialVars,
  Stage,
  Touch,
  sheetTouch: serialSheetTouch,
  sheetStage: serialSheetStage,
  touchGate: (s) =>
    serialProgress(s.actions).done
      ? { ok: true, hint: `${TASKS.length}つをためしました` }
      : { ok: false, hint: `${TASKS.length}つをためすと次へ進めます` },
});
