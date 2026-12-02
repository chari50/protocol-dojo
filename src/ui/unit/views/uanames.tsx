import { UA_BLDG_URI, UA_ENDPOINT, UA_TABLE_BEFORE, type UaLocale } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHECK_PATHS,
  depthOf,
  LOCALE_GROUP,
  LOCALE_LABEL,
  LOCALES,
  namesOf,
  PREDICT_POINT,
  PREMISE,
  TASKS,
  TREE_NODES,
  taskText,
  UA_DONE,
  UA_VARIANTS,
  UA_WORDS,
  type UaVariant,
  uaSheetStage,
  uaSheetTouch,
  uaSim,
  uaVars,
} from "./uanames-variants";
import "./intro.css";
import "./send.css";
import "./safety.css";
import "./theme7.css";
import "./addrnames.css";

/**
 * Unit 3-7 「OPC UA の木と3つの名前」: open a node of the tree (sim_action `open`) and switch
 * the language the server answers in (sim_action `locale`). Names come from the engine's tree.
 */

type P = DrillProps<UaVariant>;

function Table({ label, table, testId }: { label: string; table: readonly string[]; testId: string }) {
  return (
    <figure class="an-table" data-testid={testId}>
      <figcaption class="cap">{label}</figcaption>
      <ol class="an-uris">
        {table.map((u) => (
          <li key={u} class={u === UA_BLDG_URI ? "hit" : ""}>
            {u}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <p class="an-line">
          AHU-1 の還気温度: 更新前は <code>{PREDICT_POINT}</code> で読んでいた
        </p>
        <Table label="名前空間の一覧（更新前、先頭が 0）" table={UA_TABLE_BEFORE} testId="ua-before" />
        <Table label="名前空間の一覧（更新後、先頭が 0）" table={s.variant.after} testId="ua-after" />
        <p class="an-note">s=AHU-1.RA-T と、その名前空間の URI（{UA_BLDG_URI}）は、更新の前後で同じ</p>
      </div>
    );
  return (
    <div class="wo-scene dr-pad hs-scene">
      <figure class="an-table" data-testid="ua-check">
        <figcaption class="cap">サーバー {UA_ENDPOINT} の木</figcaption>
        <ul class="an-uris">
          {CHECK_PATHS.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </figure>
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const sim = uaSim(s.actions);
  const now = () => uaSim(drillState(log.all(), unitId, UA_VARIANTS, "").actions);
  const open = (node: string) => {
    if (now().open === node) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "open", node } });
  };
  const setLocale = (locale: UaLocale) => {
    if (now().locale === locale) return;
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "locale", locale } });
  };
  const node = TREE_NODES.find((n) => n.nodeId === sim.open) ?? TREE_NODES[0];
  return (
    <div class="wo-scene dr-pad an-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>{UA_ENDPOINT}</span>
          <span class="proto">OPC UA</span>
        </div>
        <fieldset class="rg-forms t7-stores" aria-label={LOCALE_GROUP}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              class="rg-form"
              aria-pressed={sim.locale === l}
              onClick={() => setLocale(l)}
            >
              {LOCALE_LABEL[l]}
            </button>
          ))}
        </fieldset>
      </div>
      <ul class="an-tree" aria-label="サーバーの木">
        {TREE_NODES.map((n) => (
          <li key={n.nodeId} style={{ paddingLeft: `${depthOf(n) * 16}px` }}>
            <button
              type="button"
              class="an-node"
              aria-pressed={sim.open === n.nodeId}
              onClick={() => open(n.nodeId)}
            >
              <Icon name={depthOf(n) === 2 ? "device_thermostat" : "devices"} />
              <span>{n.displayName[sim.locale]}</span>
            </button>
          </li>
        ))}
      </ul>
      {node && (
        <dl class="an-names" data-testid="ua-names" aria-live="polite">
          {namesOf(node, sim.locale).map(([dt, dd]) => (
            <div key={dt}>
              <dt>{dt}</dt>
              <dd>{dd}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function Touch({ s }: P) {
  const sim = uaSim(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {UA_WORDS.map(([dt, dd]) => (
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
                <span class="tx">{on ? tx.done : "上の木と言語のボタンで ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done.length === TASKS.length && (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{UA_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: how the product takes a NodeId. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、points.csv の node_id 列に NodeId を ns=2;s=… や
        ns=3;i=… の形で書きます。この形でない文字（DisplayName や nsu=
        の形）は、設定を読み込むときに断ります。名前空間の番号は URI
        に合わせて自動では直さないので、サーバーを更新したら一覧を確かめます。
      </span>
    </p>
  );
}

defineDrill<UaVariant>({
  sim: "uanames",
  variants: UA_VARIANTS,
  nextPreviewUnit: "3-8",
  vars: uaVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => uaSheetTouch(),
  sheetStage: uaSheetStage,
  touchGate: (s) =>
    uaSim(s.actions).done.length === TASKS.length
      ? { ok: true, hint: "3つをためしました" }
      : { ok: false, hint: "3つをためすと次へ進めます" },
});
