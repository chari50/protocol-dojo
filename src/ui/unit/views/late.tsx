import { hhmm } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_SCENE,
  CLOCKS,
  cutCaption,
  inDbAt,
  JOB_KEYS,
  JOB_LABEL,
  JOB_OFFSET_MIN,
  type JobKey,
  LATE_DONE,
  LATE_VARIANTS,
  LATE_WORDS,
  type LateVariant,
  lateSheetStage,
  lateSheetTouch,
  lateSim,
  lateVars,
  PREDICT_CUT_TO,
  PREMISE,
  rowsAt,
  SCENE_NAME,
  SCENE_TAG,
  SEND_NOW,
  savedAt,
  TASKS,
  taskText,
} from "./late-variants";
import "./intro.css";
import "./send.css";
import "./theme7.css";

/**
 * Unit 7-3 「遅れて届いた点」: move the clock (sim_action `clock`) and switch the hourly job
 * (sim_action `job`), and read the hour's values and the saved mean from src/engine/late.ts.
 */

type P = DrillProps<LateVariant>;

const pct = (hhmmText: string) => {
  const [h = "0", m = "0"] = hhmmText.split(":");
  return ((Number(h) * 60 + Number(m)) / 1440) * 100;
};

/** A day from 00:00 to 24:00 with the time the line was down marked; no reads are drawn. */
function CutBar({ from, to, note }: { from: string; to: string; note?: string }) {
  const left = pct(from);
  const width = pct(to) - left;
  const tail = note ? `（${note}）` : "";
  return (
    <figure class="t7-day" aria-label={`${cutCaption(from, to)}${tail}`}>
      <div class="t7-bar">
        <span class="t7-band" style={{ left: `${left}%`, width: `${width}%` }} />
      </div>
      <div class="t7-ticks" aria-hidden="true">
        <span>00:00</span>
        <span>12:00</span>
        <span>24:00</span>
      </div>
      <figcaption class="cap">
        {cutCaption(from, to)}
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
              {t("AHU-1 の還気温度（AHU-1.RA-T）: {e}ごとに読み、読んだ時刻（gateway_ts）を付けて送る。")}
              {SEND_NOW}
            </span>
          </li>
          <li>
            <Icon name="cloud" />
            <span>
              クラウド: 値は読んだ時刻の位置に DB へ入れる。毎時{JOB_OFFSET_MIN}
              分に、前の1時間の平均を1回だけ出して、1時間ごとの平均の表に保存する
            </span>
          </li>
        </ul>
        <CutBar
          from={s.variant.cutFrom}
          to={PREDICT_CUT_TO}
          note={`その間の値は ${PREDICT_CUT_TO} すぎに outbox から届いた`}
        />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <CutBar from={hhmm(CHECK_SCENE.cutFrom)} to={hhmm(CHECK_SCENE.cutTo)} />
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <CutBar from={hhmm(CHECK_SCENE.cutFrom)} to={hhmm(CHECK_SCENE.cutTo)} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = lateSim(s.actions);
  const now = () => lateSim(drillState(log.all(), unitId, LATE_VARIANTS, "").actions);
  const setJob = (job: JobKey) => {
    if (now().job === job) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "job", job } });
  };
  const setClock = (clock: string) => {
    if (now().clock === clock) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "clock", clock } });
  };
  const rows = rowsAt(sim.clock);
  const saved = savedAt(sim.job, sim.clock);
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>
            AHU-1 {SCENE_NAME}（{SCENE_TAG}）
          </span>
          <span class="proto">13時台</span>
        </div>
        <fieldset class="rg-forms t7-stores" aria-label="時計">
          {CLOCKS.map((c) => (
            <button
              key={c}
              type="button"
              class="rg-form"
              aria-pressed={sim.clock === c}
              onClick={() => setClock(c)}
            >
              <span class="vh">時計 </span>
              {c}
            </button>
          ))}
        </fieldset>
        <fieldset class="rg-forms t7-stores" aria-label="集計の作り">
          {JOB_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              class="rg-form"
              aria-pressed={sim.job === k}
              onClick={() => setJob(k)}
            >
              {JOB_LABEL[k]}
            </button>
          ))}
        </fieldset>
      </div>
      <dl class="ob-counts t7-count" aria-label="1時間ごとの平均の表">
        <div class="ob-box">
          <dt>13時台の平均（表に保存した値）</dt>
          <dd data-testid="lt-mean">{saved ? `${saved.mean}℃` : "まだありません"}</dd>
          {saved && (
            <dd data-testid="lt-from">
              {saved.count}件から・{saved.at} に計算
            </dd>
          )}
        </div>
      </dl>
      <figure class="t7-recs" data-testid="lt-rows">
        <table>
          <caption>
            DB の13時台（時刻は gateway_ts）: {inDbAt(sim.clock)}件・時計 {sim.clock}
          </caption>
          <thead>
            <tr>
              <th scope="col">読んだ</th>
              <th scope="col">値</th>
              <th scope="col">クラウドが受けた</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.read}>
                <td>{r.read}</td>
                <td>{r.value}℃</td>
                <td>{r.received ?? "（まだ outbox）"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
      <span class="vh" aria-live="polite">
        {saved ? `13時台の平均は ${saved.count}件から出した ${saved.mean}℃ です。` : ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = lateSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {LATE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">
        場面: <b>{PREMISE}</b>
      </p>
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
          <span>{LATE_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product sends, and what the cloud does. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、json_v1
        の1件に読んだ時刻（timestamp）を入れて送り、送った時刻や受けた時刻は入れません。受けた時刻を付けるのも、平均を出すのも、クラウドの側です。回線が戻ると、outbox
        の値を古い順に送るので、遅れた値は回線が戻ったあとにまとめて届きます。
      </span>
    </p>
  );
}

defineDrill<LateVariant>({
  sim: "late",
  variants: LATE_VARIANTS,
  nextPreviewUnit: "7-4",
  vars: lateVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => lateSheetTouch(),
  sheetStage: lateSheetStage,
  touchGate: (s) =>
    lateSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "3つをためしました" }
      : { ok: false, hint: "3つをためすと次へ進めます" },
});
