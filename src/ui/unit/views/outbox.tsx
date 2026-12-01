import { Icon } from "../../parts/Icon";
import { RoutePath } from "../../parts/route-path";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  edgeRows,
  LONG_H,
  OUTBOX_DONE,
  OUTBOX_PREMISE,
  OUTBOX_PREMISE_LEAD,
  OUTBOX_VARIANTS,
  OUTBOX_WORDS,
  type OutboxVariant,
  outboxSheetStage,
  outboxSheetTouch,
  outboxSim,
  outboxVars,
  RETENTION_H,
  SCENE_INTERVAL_S,
  SCENE_POINTS,
  SHORT_H,
  spanText,
  TASKS,
  taskText,
} from "./outbox-variants";
import "./intro.css";
import "./send.css";

/**
 * Unit 6-2 「回線が切れている間の値」: cut the line, move the clock, restore the line, and
 * watch the outbox count. Each button is a sim_action `line` (up: boolean) or `advance`
 * (hours).
 */

type P = DrillProps<OutboxVariant>;

function Stage(p: P) {
  const { step, s, unit, emit, t } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <RoutePath
          open={["A", "B"]}
          focus="C"
          caption="区間C（ゲートウェイ→クラウド）が切れている"
          inner={false}
        />
        <ul class="hs-flow" aria-label="ゲートウェイの設定">
          <li>
            <Icon name="router" />
            <span>{t("ゲートウェイ: {p}点を{e}ごとに読み、値が変わらなくても毎回送る")}</span>
          </li>
          <li>
            <Icon name="schedule" />
            <span>{t("切れている間に読んだ回: {n}回")}</span>
          </li>
          <li>
            <Icon name="schedule" />
            <span>outbox の保持期間: {RETENTION_H}時間（それより古い値は消す）</span>
          </li>
        </ul>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <RoutePath
          open={["A", "B"]}
          focus="C"
          caption="区間C（ゲートウェイ→クラウド）が、工事で数時間切れる"
        />
        <ul class="hs-flow" aria-label="ゲートウェイの設定">
          <li>
            <Icon name="router" />
            <span>ゲートウェイ: AHU-1 の2点を{spanText(SCENE_INTERVAL_S)}ごとに読む</span>
          </li>
          <li>
            <Icon name="schedule" />
            <span>outbox の保持期間: {RETENTION_H}時間</span>
          </li>
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <RoutePath open={["A", "B", "C"]} caption="回線が戻ると、outbox の値を古い順に送る" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = outboxSim(s.actions);
  const now = () => outboxSim(drillState(log.all(), unitId, OUTBOX_VARIANTS, "").actions);
  const send = (payload: { action: "line"; up: boolean } | { action: "advance"; hours: number }) => {
    const n = now();
    if (payload.action === "line" && n.up === payload.up) return;
    if (payload.action === "advance" && n.up) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  };
  const rows = edgeRows(sim);
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>AHU-1 → GW-1 → クラウド</span>
          <span class="proto">{spanText(SCENE_INTERVAL_S)}ごと・2点</span>
        </div>
        <fieldset class="ob-ctl" aria-label="回線と時計">
          <button
            type="button"
            class="rg-form"
            aria-pressed={!sim.up}
            onClick={() => send({ action: "line", up: !sim.up })}
          >
            {sim.up ? "回線を切る" : "回線を戻す"}
          </button>
          <button
            type="button"
            class="rg-form"
            disabled={sim.up}
            onClick={() => send({ action: "advance", hours: SHORT_H })}
          >
            {SHORT_H}時間進める
          </button>
          <button
            type="button"
            class="rg-form"
            disabled={sim.up}
            onClick={() => send({ action: "advance", hours: LONG_H })}
          >
            {LONG_H / 24}日進める
          </button>
        </fieldset>
      </div>
      <dl class="ob-counts" aria-label="件数">
        <div class="ob-box">
          <dt>outbox</dt>
          <dd data-testid="ob-kept">{sim.kept}件</dd>
        </div>
        <div>
          <dt>クラウドが受けた</dt>
          <dd data-testid="ob-delivered">{sim.delivered}件</dd>
        </div>
        <div>
          <dt>消えた</dt>
          <dd data-testid="ob-dropped">{sim.dropped}件</dd>
        </div>
      </dl>
      <p class="ob-state" data-testid="ob-state">
        {sim.up ? (
          <>
            回線: <b>つながっている</b>（読んだ値をすぐ送る）
          </>
        ) : (
          <>
            回線: <b>切れている</b>（切れてから {sim.outageS / 3600}時間）
          </>
        )}
      </p>
      {rows && (
        <ul class="hs-flow ob-rows" aria-label="outbox の端の値">
          <li>
            <Icon name="history" />
            <span>いちばん古い1件: {rows.oldest}</span>
          </li>
          <li>
            <Icon name="schedule" />
            <span>いちばん新しい1件: {rows.newest}</span>
          </li>
        </ul>
      )}
      <span class="vh" aria-live="polite">
        {`outbox ${sim.kept}件、クラウドが受けた ${sim.delivered}件、消えた ${sim.dropped}件です。`}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = outboxSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {OUTBOX_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <p class="ob-premise">
        場面: <b>{OUTBOX_PREMISE_LEAD}</b>
        {OUTBOX_PREMISE}
      </p>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {sim.reached} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((k, i) => {
          const on = i < sim.reached;
          const rec = sim.records[i];
          const tx = rec ? taskText(k, rec) : taskText(k);
          return (
            <li key={k} class={`${on ? "ok" : ""}${i === sim.reached ? " now" : ""}`} data-task={k}>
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
      {sim.done && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{OUTBOX_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: where the product keeps its outbox. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、読んだ値をまずゲートウェイの中の SQLite
        のファイルに1件ずつ入れ、そこから送ります。送れなかった件は、30秒・60秒・120秒…（長くても15分）と間を広げて送り直します。保持期間（retention_hours、既定
        72時間）と大きさ（max_size_mb、既定 500
        メガバイト）を超えた分は、古い値から送れないまま消し、ログに残します。
      </span>
    </p>
  );
}

defineDrill<OutboxVariant>({
  sim: "outbox",
  variants: OUTBOX_VARIANTS,
  nextPreviewUnit: "6-3",
  vars: outboxVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => outboxSheetTouch(),
  sheetStage: outboxSheetStage,
  touchGate: (s) =>
    outboxSim(s.actions).done
      ? { ok: true, hint: "3つをためしました" }
      : { ok: false, hint: "3つをためすと次へ進めます" },
});
