import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CAUSE_ORDER,
  CAUSES,
  type ChoiceKey,
  INCIDENT_DONE,
  INCIDENT_VARIANTS,
  INCIDENT_WORDS,
  INCIDENTS,
  type IncidentVariant,
  incidentFeedback,
  incidentProgress,
  incidentSheetStage,
  incidentSheetTouch,
  incidentVars,
  STOP_ORDER,
  STOPS,
} from "./incident-variants";
import "./intro.css";
import "./safety.css";

/**
 * Unit 8-1 「読むだけでも危ない」: three scenes, each joined to its cause and then to how
 * to stop it. Each pick is a sim_action `cause` or `stop` with the scene's key.
 */

type P = DrillProps<IncidentVariant>;

const ALL = INCIDENTS.map((c) => c.key);

function Tiles({
  causes,
  stopped,
  now,
}: {
  causes: readonly string[];
  stopped: readonly string[];
  now?: string;
}) {
  return (
    <ul class="pr-tiles sf-tiles" aria-label="3つの場面">
      {INCIDENTS.map((c, i) => {
        const done = stopped.includes(c.key);
        return (
          <li key={c.key} class={`${done ? "ok" : ""}${now === c.key ? " now" : ""}`} data-scene={c.key}>
            <b>
              {i + 1}. {c.label}
            </b>
            <span class="ro-who">{causes.includes(c.key) ? "原因: つないだ" : "原因: ？"}</span>
            <span class="pr-proto">{done ? "止め方: つないだ" : "止め方: ？"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** 予想: who asks the controller, and how long one answer takes. */
function Net({ p }: { p: P }) {
  const { t, step } = p;
  return (
    <ul class="sf-net" aria-label="制御盤に問い合わせる2つの仕組み">
      <li>
        <Icon name="monitoring" />
        <b>中央監視</b>
        <small>制御盤に問い合わせる</small>
      </li>
      <li class="sf-ddc">
        <Icon name="device_thermostat" />
        <b>制御盤</b>
        <small>{step === 1 ? t("1つずつ答える・1回 {t}秒") : "1つずつ答える"}</small>
      </li>
      <li>
        <Icon name="router" />
        <b>ゲートウェイ</b>
        <small>{step === 1 ? t("{i}秒ごとに{n}回") : "決めた間隔で読む"}</small>
      </li>
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad sf-scene">
        <Net p={p} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles causes={ALL} stopped={ALL} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = incidentProgress(s.actions);
  const card = prog.current;
  const pick = (value: ChoiceKey) => {
    const now = incidentProgress(drillState(log.all(), unitId, INCIDENT_VARIANTS, "").actions);
    if (!now.current) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: now.phase, scene: now.current.key, pick: value },
    });
  };
  const fb = prog.last ? incidentFeedback(prog.last) : "";
  const order = prog.phase === "cause" ? CAUSE_ORDER : STOP_ORDER;
  const text = prog.phase === "cause" ? CAUSES : STOPS;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles causes={prog.causes} stopped={prog.stopped} now={card?.key} />
      {card ? (
        <div class="pr-ask">
          <p class="pr-card sf-card" data-testid="in-card">
            <span>{card.scene}</span>
            <b>{prog.phase === "cause" ? "原因は？" : "止め方は？"}</b>
          </p>
          <fieldset class="pr-picks sf-picks" aria-label={prog.phase === "cause" ? "原因" : "止め方"}>
            {order.map((k) => (
              <button key={k} type="button" class="pr-pick sf-pick" onClick={() => pick(k)}>
                {text[k]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            3つの場面を、原因と止め方につなぎました。
            <small>{INCIDENT_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="in-fb">
        {fb}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = incidentProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {INCIDENT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>つないだ場面</span>
        <span data-testid="scene-count">
          {prog.stopped.length} / {INCIDENTS.length}
        </span>
      </div>
      <ul class="nc-list" aria-label="場面ごとの止め方">
        {INCIDENTS.map((c, i) => {
          const on = prog.stopped.includes(c.key);
          return (
            <li key={c.key} class={on ? "ok" : ""} data-stop={c.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>
                  {i + 1}. {c.label}
                </b>
                <span class="tx">{on ? `止め方: ${STOPS[c.key]}` : "つなぐと、止め方が出ます。"}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** 用語と完了: where the product this course follows keeps the load in check. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、つなぐ前に台帳を点検するコマンドで、機器ごとの1周期・1秒あたりの問い合わせの数を、通信せずに見積もります。機器を探す
        Who-Is は、ふだんの運転からは送れず、手で範囲（100台まで）を決めて送るときだけ使えます。
      </span>
    </p>
  );
}

defineDrill<IncidentVariant>({
  sim: "incident",
  variants: INCIDENT_VARIANTS,
  nextPreviewUnit: "8-2",
  vars: incidentVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => incidentSheetTouch(),
  sheetStage: incidentSheetStage,
  touchGate: (s) =>
    incidentProgress(s.actions).done
      ? { ok: true, hint: "3つの場面をつなぎました" }
      : { ok: false, hint: "3つの場面を原因と止め方につなぐと次へ進めます" },
});
