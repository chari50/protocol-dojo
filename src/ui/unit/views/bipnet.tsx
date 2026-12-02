import { BIP_SUBNETS, type BipSubnet } from "../../../engine";
import { Icon } from "../../parts/Icon";
import {
  BIP_DONE,
  BIP_VARIANTS,
  BIP_WORDS,
  type BipVariant,
  bipSheetStage,
  bipSheetTouch,
  bipSim,
  bipVars,
  CHECK_FACTS,
  DIRECT,
  devName,
  GW,
  type Last,
  PREMISE,
  RULES,
  SUB_IDS,
  TASKS,
  taskText,
} from "./bipnet-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./units-2-9-3-9.css";

/**
 * Unit 3-9 「サブネットの向こうの BACnet 機器」: the learner puts relays on subnets A・B・C
 * (sim_action `relay`), sends a Who-Is with no range (`whois`) or reads AHU-61 at its address
 * (`direct`). Who is reached comes from src/engine/bbmd.ts.
 */

type P = DrillProps<BipVariant>;

function Subnet({ s, relay, last }: { s: BipSubnet; relay: boolean; last: Last | null }) {
  return (
    <figure class="sl-line bn-net" data-testid={`bn-${s.id}`}>
      <figcaption class="cap">
        <b>サブネット {s.id}</b> {s.cidr}・中継の機器{relay ? "あり" : "なし"}
        {s.id === "A" ? `・${GW}がいる` : ""}
      </figcaption>
      <ul class="sl-devs" aria-label={`サブネット ${s.id} の機器`}>
        {s.devices.map((d) => {
          const got = last?.got.includes(d.name) ?? false;
          return (
            <li key={d.name} class={got ? "hit" : ""}>
              <b>{devName(d.name)}</b>
              {last && <span>{got ? "着いた" : "着かない"}</span>}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, emit } = p;
  if (step === 2) return <TouchStage s={s} emit={emit} />;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad sl-scene">
        {BIP_SUBNETS.map((x) => (
          <Subnet key={x.id} s={x} relay={s.variant.relays.includes(x.id)} last={null} />
        ))}
        <ul class="t4-rows bn-rules" data-testid="bn-predict">
          {RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line" data-testid={step === 3 ? "bn-check" : "bn-term"}>
        <figcaption class="cap">質問の建物</figcaption>
        <ul class="t4-rows">
          {CHECK_FACTS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </figure>
    </div>
  );
}

function TouchStage({ s, emit }: { s: P["s"]; emit: P["emit"] }) {
  const sim = bipSim(s.actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const toggle = (id: string) => {
    if (!SUB_IDS.includes(id)) return;
    act({ action: "relay", subnet: id });
  };
  const last = sim.last;
  const shown = last && last.relays.join() === sim.relays.join() ? last : null;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <fieldset class="rg-forms bn-relays" aria-label="中継の機器を置く">
        {SUB_IDS.map((id) => (
          <button
            key={id}
            type="button"
            class="rg-form"
            aria-pressed={sim.relays.includes(id)}
            onClick={() => toggle(id)}
          >
            {id}
          </button>
        ))}
      </fieldset>
      <div class="sl-ctl">
        <button class="btn solid" type="button" onClick={() => act({ action: "whois" })}>
          Who-Is を送る（範囲なし）
        </button>
        <button class="btn" type="button" onClick={() => act({ action: "direct" })}>
          {DIRECT.name} を直接読む
        </button>
      </div>
      {BIP_SUBNETS.map((x) => (
        <Subnet key={x.id} s={x} relay={sim.relays.includes(x.id)} last={shown} />
      ))}
      <p class="pr-fb" aria-live="polite" data-testid="bn-fb">
        {shown
          ? shown.kind === "whois"
            ? `Who-Is（範囲なし）: ${shown.got.length}台に着きました。`
            : `${DIRECT.ip} への読み取り: ${shown.got.join("・") || "どこにも"}に着きました。`
          : last
            ? "中継の機器を置き換えました。もう一度送ってみましょう。"
            : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = bipSim(s.actions);
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {BIP_WORDS.map(([dt, dd]) => (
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
                <span class="tx">{on ? tx.done : "上の画面で ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done.length === TASKS.length && (
        <p class="pr-done qv-done">
          <Icon name="check_circle-fill" />
          <span>{BIP_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product does with BACnet/IP broadcasts. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）の gateway.yaml には、BBMD の設定も、Foreign Device
        登録の設定もありません。Who-Is
        は自分のサブネットに放送するので、サブネットの向こうの機器は、両方のサブネットに、互いを登録した BBMD
        があれば見つかります。なければ device_addresses に IP アドレスを書いて、直接読みます。なお、BACnet
        ルーターはネットワーク番号の違う BACnet ネットワークどうしをつなぐ機器で、BBMD
        がつなぐのは、同じネットワーク番号のままのサブネットどうしです。
      </span>
    </p>
  );
}

defineDrill<BipVariant>({
  sim: "bipnet",
  variants: BIP_VARIANTS,
  nextPreviewUnit: "4-1",
  vars: bipVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => bipSheetTouch(),
  sheetStage: bipSheetStage,
  touchGate: (s) =>
    bipSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "4つをためしました" }
      : { ok: false, hint: "4つをためすと次へ進めます" },
});
