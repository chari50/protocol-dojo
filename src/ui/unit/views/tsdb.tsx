import { hhmm } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_SCENE,
  moveRange,
  queryCount,
  queryMinutes,
  rangeRule,
  rowText,
  SCENE_DATE,
  SCENE_INTERVAL_MIN,
  SCENE_NAME,
  SCENE_TAG,
  STORE_LABEL,
  STORES,
  type Store,
  shownRows,
  TASKS,
  TSDB_DONE,
  TSDB_VARIANTS,
  TSDB_WORDS,
  type TsdbVariant,
  taskText,
  tsdbSheetStage,
  tsdbSheetTouch,
  tsdbSim,
  tsdbVars,
} from "./tsdb-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";

/**
 * Unit 7-1 「昨日の13時〜14時を取り出す」: pick where the day of reads is kept (sim_action `store`)
 * and the hours to take out (sim_action `range`), and read the count from src/engine/tsdb.ts.
 */

type P = DrillProps<TsdbVariant>;

const pct = (hhmmText: string) => {
  const [h = "0", m = "0"] = hhmmText.split(":");
  return ((Number(h) * 60 + Number(m)) / 1440) * 100;
};

/** A day from 00:00 to 24:00 with one range marked; no reads are drawn (the 予想 counts them). */
function DayBar({ from, to, label, note }: { from: string; to: string; label: string; note?: string }) {
  const left = pct(from);
  const width = pct(to) - left;
  const tail = note ? `（${note}）` : "";
  return (
    <figure class="t7-day" aria-label={`${label}: ${from}〜${to}${tail}`}>
      <div class="t7-bar">
        <span class="t7-band" style={{ left: `${left}%`, width: `${width}%` }} />
      </div>
      <div class="t7-ticks" aria-hidden="true">
        <span>00:00</span>
        <span>12:00</span>
        <span>24:00</span>
      </div>
      <figcaption class="cap">
        {label}: {from}〜{to}
        {tail}
      </figcaption>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit, t } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="hs-flow" aria-label="場面">
          <li>
            <Icon name="router" />
            <span>
              {t(
                `AHU-1 の${SCENE_NAME}（${SCENE_TAG}）: {e}ごとに読み、値が変わらなくても毎回クラウドへ送る`,
              )}
            </span>
          </li>
          <li>
            <Icon name="cloud" />
            <span>クラウドの DB: 昨日（{SCENE_DATE}）の1日分をためた（時刻は日本時間）</span>
          </li>
        </ul>
        <DayBar from={s.variant.from} to={s.variant.to} label="取り出す範囲" note={rangeRule(s.variant.to)} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <DayBar from={CHECK_SCENE.cutFrom} to={CHECK_SCENE.cutTo} label="昨日、回線が切れていた時間" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <DayBar from="13:00" to="14:00" label="時刻の列で決めた範囲" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = tsdbSim(s.actions);
  const now = () => tsdbSim(drillState(log.all(), unitId, TSDB_VARIANTS, "").actions);
  const setStore = (store: Store) => {
    if (now().store === store) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "store", store } });
  };
  const move = (end: "start" | "stop", by: number) => {
    const r = moveRange(now(), end, by);
    if (!r) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "range", ...r } });
  };
  const minutes = queryMinutes(sim.store, sim.startH, sim.stopH);
  const n = queryCount(sim.store, sim.startH, sim.stopH);
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>
            AHU-1 {SCENE_NAME}（{SCENE_TAG}）
          </span>
          <span class="proto">
            {SCENE_INTERVAL_MIN}分ごと・昨日 {SCENE_DATE}
          </span>
        </div>
        <fieldset class="rg-forms t7-stores" aria-label="置き場">
          {STORES.map((st) => (
            <button
              key={st}
              type="button"
              class="rg-form"
              aria-pressed={sim.store === st}
              onClick={() => setStore(st)}
            >
              {STORE_LABEL[st]}
            </button>
          ))}
        </fieldset>
        <div class="t7-knobs">
          <Knob
            label="範囲の始め"
            prevLabel="始めを1時間早くする"
            nextLabel="始めを1時間遅くする"
            onPrev={() => move("start", -1)}
            onNext={() => move("start", 1)}
          >
            <span class="dr-count">
              始め <b data-testid="t7-start">{hhmm(sim.startH * 60)}</b>
            </span>
          </Knob>
          <Knob
            label="範囲の終わり"
            prevLabel="終わりを1時間早くする"
            nextLabel="終わりを1時間遅くする"
            onPrev={() => move("stop", -1)}
            onNext={() => move("stop", 1)}
          >
            <span class="dr-count">
              終わり <b data-testid="t7-stop">{hhmm(sim.stopH * 60)}</b>
            </span>
          </Knob>
        </div>
      </div>
      <dl class="ob-counts t7-count" aria-label="取り出した結果">
        <div class="ob-box">
          <dt>取り出した件数</dt>
          <dd data-testid="t7-n">{n}件</dd>
        </div>
      </dl>
      <ul class="t7-rows" data-testid="t7-rows" aria-label="取り出した値">
        {minutes.length === 0 ? (
          <li>（この範囲に入る値はありません）</li>
        ) : (
          shownRows(minutes).map((m, i) => (
            <li key={`${i}-${m}`}>{m === null ? `…（ほか ${minutes.length - 4}件）` : rowText(m)}</li>
          ))
        )}
      </ul>
      <span class="vh" aria-live="polite">
        {`${STORE_LABEL[sim.store]}、${hhmm(sim.startH * 60)}〜${hhmm(sim.stopH * 60)} は ${n}件です。`}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = tsdbSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {TSDB_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {sim.done.length} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((k) => {
          const on = sim.done.includes(k);
          const tx = taskText(k);
          return (
            <li key={k} class={on ? "ok" : ""} data-task={k}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{tx.title}</b>
                <span class="tx">{on ? tx.done : "上のボタンで ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done.length === TASKS.length && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{TSDB_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product sends and what it keeps itself. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、値をためる DB
        を持ちません。読んだ回ごとに、読んだ時刻（timestamp）を付けた json_v1 の1件をクラウドの API
        へ送り、ためるのは受け取ったクラウドの側です。ゲートウェイの中の SQLite
        は、送れなかった値を送り直すための outbox です。
      </span>
    </p>
  );
}

defineDrill<TsdbVariant>({
  sim: "tsdb",
  variants: TSDB_VARIANTS,
  nextPreviewUnit: "7-2",
  vars: tsdbVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => tsdbSheetTouch(),
  sheetStage: tsdbSheetStage,
  touchGate: (s) =>
    tsdbSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "3つをためしました" }
      : { ok: false, hint: "3つをためすと次へ進めます" },
});
