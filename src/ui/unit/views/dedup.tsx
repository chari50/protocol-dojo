import { API_TIMEOUT_S, CUTS, type Cut, RECEIVERS, type Receiver } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { RoutePath } from "../../parts/route-path";
import { useLog } from "../../shell/log-context";
import {
  CHECK_LAST_STATUS,
  CHECK_ROWS,
  CHECK_TAG,
  CUT_LABEL,
  cloudLine,
  DEDUP_DONE,
  DEDUP_VARIANTS,
  DEDUP_WORDS,
  type DedupVariant,
  dedupSheetStage,
  dedupSheetTouch,
  dedupSim,
  dedupVars,
  gatewayLine,
  ITEM_CAPTION,
  itemJson,
  RECEIVER_LABEL,
  SCENE_GATEWAY,
  SCENE_NAME,
  TASKS,
  taskText,
} from "./dedup-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";
import "./send.css";
import "./theme7.css";

/**
 * Unit 6-4 「返事が来ないまま送り直す」: pick where the line breaks (sim_action `cut`) and what the
 * cloud does with each request (sim_action `receiver`), then send (sim_action `send`). The two
 * logs and the row count come from src/engine/dedup.ts.
 */

type P = DrillProps<DedupVariant>;

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <RoutePath open={["A", "B"]} focus="C" caption="区間C（ゲートウェイ→クラウド）で1件を送る" />
        <ul class="hs-flow" aria-label="場面">
          <li>
            <Icon name="router" />
            <span>
              ゲートウェイ（{SCENE_GATEWAY}）: AHU-1 の{SCENE_NAME}の1件を API へ送る。返事を{API_TIMEOUT_S}
              秒待ち、来なければ同じ1件を送り直す（返事が来るまで）
            </span>
          </li>
          <li>
            <Icon name="cloud" />
            <span>クラウドの受け口: 受けた1件を、表に1行ずつ足していく（measurement_id は見ない）</span>
          </li>
        </ul>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <figure class="t7-recs" data-testid="dd-check">
          <table>
            <caption>クラウドの表（{CHECK_TAG} の 13:10 の行）</caption>
            <thead>
              <tr>
                <th scope="col">timestamp</th>
                <th scope="col">value</th>
                <th scope="col">measurement_id</th>
              </tr>
            </thead>
            <tbody>
              {CHECK_ROWS.map((r, i) => (
                <tr key={`${i}-${r.id}`}>
                  <td>{r.timestamp}</td>
                  <td>{r.value}</td>
                  <td>{r.id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
        <ul class="t7-rows t7-tight" aria-label="ゲートウェイの記録（この1件）">
          <li>ゲートウェイの記録（この1件）</li>
          <li>1回目: タイムアウト</li>
          <li>2回目: {CHECK_LAST_STATUS}</li>
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <RoutePath open={["A", "B", "C"]} caption="区間C（ゲートウェイ→クラウド）で送り直す" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = dedupSim(s.actions);
  const now = () => dedupSim(drillState(log.all(), unitId, DEDUP_VARIANTS, "").actions);
  const setCut = (cut: Cut) => {
    if (now().cut === cut) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "cut", cut } });
  };
  const setReceiver = (receiver: Receiver) => {
    if (now().receiver === receiver) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "receiver", receiver } });
  };
  const send = () => emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "send" } });
  const last = sim.last;
  return (
    <div class="wo-scene dr-pad">
      <figure class="wo-json dr-json hs-req" data-testid="dd-item">
        <figcaption class="cap">{ITEM_CAPTION}</figcaption>
        {itemJson()}
      </figure>
      <div class="controller">
        <fieldset class="rg-forms" aria-label="切れる所">
          {CUTS.map((c) => (
            <button
              key={c}
              type="button"
              class="rg-form"
              aria-pressed={sim.cut === c}
              onClick={() => setCut(c)}
            >
              {CUT_LABEL[c]}
            </button>
          ))}
        </fieldset>
        <fieldset class="rg-forms" aria-label="受け手">
          {RECEIVERS.map((r) => (
            <button
              key={r}
              type="button"
              class="rg-form"
              aria-pressed={sim.receiver === r}
              onClick={() => setReceiver(r)}
            >
              {RECEIVER_LABEL[r]}
            </button>
          ))}
        </fieldset>
        <div class="wo-pair">
          <button type="button" class="btn solid" onClick={send}>
            送る
          </button>
        </div>
      </div>
      {last ? (
        <>
          <dl class="ob-counts t7-count" aria-label="送った結果">
            <div class="ob-box">
              <dt>
                クラウドに残った行（{CUT_LABEL[last.cut]}・{RECEIVER_LABEL[last.receiver]}）
              </dt>
              <dd data-testid="dd-rows">{last.run.rows}行</dd>
            </div>
          </dl>
          <ul class="t7-rows t7-tight" data-testid="dd-gateway" aria-label="ゲートウェイの記録">
            <li>ゲートウェイの記録</li>
            {last.run.attempts.map((a, i) => (
              <li key={`g${i}`}>{gatewayLine(a, i)}</li>
            ))}
          </ul>
          <ul class="t7-rows" data-testid="dd-cloud" aria-label="クラウドの中">
            <li>クラウドの中</li>
            {last.run.attempts.map((a, i) => (
              <li key={`c${i}`}>{cloudLine(a, i, last.receiver)}</li>
            ))}
          </ul>
        </>
      ) : (
        <p class="ob-state">切れる所と受け手を選び、「送る」を押しましょう。</p>
      )}
      <span class="vh" aria-live="polite">
        {last ? `クラウドに残ったのは ${last.run.rows}行です。` : ""}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = dedupSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {DEDUP_WORDS.map(([dt, dd]) => (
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
          <span>{DEDUP_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: how the product carries the number. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、1件ごとの measurement_id を、本文と、HTTP の
        Idempotency-Key という欄の両方に入れて送ります。この欄は IETF で話し合っている案（Internet-Draft。まだ
        RFC ではありません）です。受け口が 409 を返したときも、理由を問わず届いたとして outbox
        から消します。同じ秒に同じ点を2回読んだ値は、あとから入れようとした方は outbox
        に入れず、前の1件だけが残ります。
      </span>
    </p>
  );
}

defineDrill<DedupVariant>({
  sim: "dedup",
  variants: DEDUP_VARIANTS,
  nextPreviewUnit: "6-5",
  vars: dedupVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => dedupSheetTouch(),
  sheetStage: dedupSheetStage,
  touchGate: (s) =>
    dedupSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "4つをためしました" }
      : { ok: false, hint: "4つをためすと次へ進めます" },
});
