import { oidText, UPS_IP, upsObject } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  COLUMN_JA,
  LINES,
  OID_DONE,
  OID_VARIANTS,
  OID_WORDS,
  type OidVariant,
  OUTPUT_VOLTAGE,
  oidSheetStage,
  oidSheetTouch,
  oidSim,
  oidVars,
  outcomeText,
  PREMISE,
  requested,
  SUFFIXES,
  type Suffix,
  suffixLabel,
  TASKS,
  TREE,
  taskText,
  UPTIME_OID,
} from "./oidtree-variants";
import "./intro.css";
import "./send.css";
import "./safety.css";
import "./theme7.css";
import "./addrnames.css";

/**
 * Unit 3-8 「UPS の値を OID で指す」: pick an item of UPS-1's tree (sim_action `pick`), the part
 * added after its number (`suffix`), and send Get (`get`). Answers come from src/engine/snmpget.ts.
 */

type P = DrillProps<OidVariant>;

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 1) {
    const col = s.variant.column;
    return (
      <div class="wo-scene dr-pad hs-scene">
        <figure class="an-table" data-testid="oid-predict">
          <figcaption class="cap">UPS-1（{UPS_IP}）の出力の表（RFC 1628）: 出力の線1本が1行</figcaption>
          <ul class="an-uris">
            <li>行の番号（upsOutputLineIndex）: {LINES.join("・")}</li>
            <li>
              出力の{COLUMN_JA[col]}の列（{col}）の番号: {oidText(upsObject(col).oid)}
            </li>
          </ul>
        </figure>
      </div>
    );
  }
  return (
    <div class="wo-scene dr-pad hs-scene">
      <figure class="an-table" data-testid="oid-check">
        <figcaption class="cap">UPS-1（{UPS_IP}、SNMP v2c）の3つの値</figcaption>
        <ul class="an-uris">
          <li>sysUpTime {UPTIME_OID}</li>
          <li>upsBatteryTemperature {oidText(upsObject("upsBatteryTemperature").oid)}</li>
          <li>upsOutputVoltage {oidText(OUTPUT_VOLTAGE.oid)}</li>
        </ul>
      </figure>
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = oidSim(s.actions);
  const now = () => oidSim(drillState(log.all(), unitId, OID_VARIANTS, "").actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const pick = (key: string) => {
    if (now().pick !== key) act({ action: "pick", key });
  };
  const setSuffix = (suffix: Suffix) => {
    if (now().suffix !== suffix) act({ action: "suffix", suffix });
  };
  const last = sim.last;
  return (
    <div class="wo-scene dr-pad an-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>UPS-1 {UPS_IP}</span>
          <span class="proto">SNMP v2c</span>
        </div>
        <ul class="an-tree" aria-label="UPS-1 の木">
          {TREE.map((t) => (
            <li key={t.key} style={{ paddingLeft: `${t.depth * 16}px` }}>
              <button
                type="button"
                class="an-node"
                aria-pressed={sim.pick === t.key}
                onClick={() => pick(t.key)}
              >
                <Icon name={t.kind === "branch" ? "devices" : "sensors"} />
                <span>
                  {t.key}
                  <br />
                  <small>{t.label}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <fieldset class="rg-forms an-suffix" aria-label="番号の後ろに付けるもの">
          {SUFFIXES.map((x) => (
            <button
              key={x}
              type="button"
              class="rg-form"
              aria-pressed={sim.suffix === x}
              onClick={() => setSuffix(x)}
            >
              {suffixLabel(x)}
            </button>
          ))}
        </fieldset>
        <p class="an-oid" data-testid="oid-to-send">
          送る OID: {oidText(requested(sim.pick, sim.suffix))}
        </p>
        <button type="button" class="btn solid" onClick={() => act({ action: "get" })}>
          Get する
        </button>
      </div>
      <div class="an-names" data-testid="oid-answer" aria-live="polite">
        {last ? (
          <span>
            Get {oidText(requested(last.pick, last.suffix))} → {outcomeText(last.pick, last.suffix)}
          </span>
        ) : (
          <span>まだ送っていません</span>
        )}
      </div>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = oidSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {OID_WORDS.map(([dt, dd]) => (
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
                <span class="tx">{on ? tx.done : "上の木とボタンで ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done.length === TASKS.length && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{OID_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: what the product puts in points.csv and reads. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、points.csv の oid 列に、末尾までそろえた数字の
        OID（例: 1.3.6.1.2.1.33.1.2.7.0）を書き、SNMP の Get だけで読みます。MIB
        の名前では書けません。noSuchObject や noSuchInstance
        が返った点は、送り直さずに、読めなかった点として扱います。設定で機器の時計の確かめを有効にすると、
        {UPTIME_OID}.0 も読んで、UPS の再起動に気づきます。
      </span>
    </p>
  );
}

defineDrill<OidVariant>({
  sim: "oidtree",
  variants: OID_VARIANTS,
  nextPreviewUnit: "4-1",
  vars: oidVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => oidSheetTouch(),
  sheetStage: oidSheetStage,
  touchGate: (s) =>
    oidSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "4つをためしました" }
      : { ok: false, hint: "4つをためすと次へ進めます" },
});
