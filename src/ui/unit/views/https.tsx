import { Icon } from "../../parts/Icon";
import { RoutePath } from "../../parts/route-path";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  ACT_ORDER,
  ACTS,
  type ActKey,
  API_HOST,
  BODY_RECALL,
  bodyJson,
  HTTPS_DONE,
  HTTPS_VARIANTS,
  HTTPS_WORDS,
  type HttpsVariant,
  httpsFeedback,
  httpsProgress,
  httpsSheetStage,
  httpsSheetTouch,
  httpsVars,
  REQUEST_LINES,
  SCENES,
} from "./https-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";

/**
 * Unit 6-1 「HTTPS で送る」: the request the gateway sends, then four scenes (200・401・429
 * and a failed certificate check); for each, the learner picks what happens to the item.
 * Each pick is a sim_action `act` with the scene's key.
 */

type P = DrillProps<HttpsVariant>;

function Tiles({ done, now }: { done: readonly string[]; now?: string }) {
  return (
    <ul class="pr-tiles sf-tiles" aria-label="4つの場面">
      {SCENES.map((c, i) => {
        const on = done.includes(c.key);
        return (
          <li key={c.key} class={`${on ? "ok" : ""}${now === c.key ? " now" : ""}`} data-scene={c.key}>
            <b>
              {i + 1}. {c.label}
            </b>
            <span class="pr-proto">{on ? (c.status === null ? "返事なし" : c.status) : "？"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The request: lines, then the JSON body. */
function Request() {
  return (
    <figure class="wo-json dr-json hs-req" data-testid="hs-request">
      <figcaption class="cap">ゲートウェイが送る要求（HTTPS）</figcaption>
      {[...REQUEST_LINES, "", bodyJson()].join("\n")}
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit, t } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <RoutePath open={["A", "B"]} focus="C" caption="区間C（ゲートウェイ→クラウド）で1件を送る" />
        <ul class="hs-flow" aria-label="送った1件と返事">
          <li>
            <Icon name="router" />
            <span>ゲートウェイ → クラウド（{API_HOST}）: AHU-1 の還気温度の1件を送った</span>
          </li>
          <li>
            <Icon name="cloud" />
            <span>{t("クラウド → ゲートウェイ: 状態コード {code}")}</span>
          </li>
        </ul>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="hs-flow" aria-label="社内のサーバーと証明書">
          <li>
            <Icon name="router" />
            <span>ゲートウェイ → 社内のサーバー（HTTPS）</span>
          </li>
          <li>
            <Icon name="lock" />
            <span>サーバーの証明書: 社内の認証局が発行</span>
          </li>
          <li>
            <Icon name="verified_user" />
            <span>認証局の証明書のファイル: 情報システム部から受け取れる（ゲートウェイ機に置ける）</span>
          </li>
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles done={SCENES.map((c) => c.key)} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = httpsProgress(s.actions);
  const card = prog.current;
  const pick = (value: ActKey) => {
    const now = httpsProgress(drillState(log.all(), unitId, HTTPS_VARIANTS, "").actions);
    if (!now.current) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "act", scene: now.current.key, pick: value },
    });
  };
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles done={prog.done} now={card?.key} />
      {card ? (
        <div class="pr-ask">
          <p class="pr-card sf-card" data-testid="hs-card">
            <span>{card.scene}</span>
            <span class="hs-reply">返ってきたもの: {card.reply}</span>
            <b>ゲートウェイは、この1件をどうする？</b>
          </p>
          <fieldset class="pr-picks sf-picks" aria-label="この1件の扱い">
            {ACT_ORDER.map((k) => (
              <button key={k} type="button" class="pr-pick sf-pick" onClick={() => pick(k)}>
                {ACTS[k]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            4つの場面で、1件の扱いを選びました。
            <small>{HTTPS_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="hs-fb">
        {prog.last ? httpsFeedback(prog.last) : ""}
      </p>
      <Request />
      <p class="hs-recall">{BODY_RECALL}</p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = httpsProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {HTTPS_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>扱いを選んだ場面</span>
        <span data-testid="scene-count">
          {prog.done.length} / {SCENES.length}
        </span>
      </div>
    </>
  );
}

/** 用語と完了: how the product this course follows checks the certificate. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、証明書を確かめる設定（verify_tls）が既定で true
        です。社内の認証局を使うときは、その証明書のファイルを ca_cert
        に指定し、確かめたまま送ります。verify_tls を false にすると、点検のコマンド（gateway
        doctor）が注意を出します。
      </span>
    </p>
  );
}

defineDrill<HttpsVariant>({
  sim: "https",
  variants: HTTPS_VARIANTS,
  nextPreviewUnit: "6-2",
  vars: httpsVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => httpsSheetTouch(),
  sheetStage: httpsSheetStage,
  touchGate: (s) =>
    httpsProgress(s.actions).finished
      ? { ok: true, hint: "4つの場面の扱いを選びました" }
      : { ok: false, hint: "4つの場面で1件の扱いを選ぶと次へ進めます" },
});
