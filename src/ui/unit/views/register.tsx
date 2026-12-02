import type { ComponentChildren } from "preact";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  datasheetRow,
  EDGE_TEXT,
  FORM_LABEL,
  FORMS,
  type Form,
  formulaText,
  REGISTER_MAX,
  REGISTER_VARIANTS,
  REGISTER_WORDS,
  type RegisterVariant,
  readText,
  registerProgress,
  registerSheetTouch,
  registerVars,
  TASKS,
  taskText,
} from "./register-variants";
import "./intro.css";
import "./register.css";

/**
 * Unit 1-4 「レジスタと倍率」: the value goes device → datasheet → gateway. The device's
 * register holds a whole number (−／＋), the datasheet row gives the scale, and the gateway
 * multiplies by the scale it is set to (×1・×0.1・×0.01), with the formula on screen. Each
 * change records the register and the scale (sim_action `register`); every reading comes
 * from src/engine/scale.ts.
 */

type P = DrillProps<RegisterVariant>;

/** One row of the device's datasheet: the scale is written here, not sent by the device. */
function DatasheetRow({ v }: { v: RegisterVariant }) {
  const row = datasheetRow(v);
  return (
    <table class="rg-list rg-sheet">
      <caption>
        <Icon name="content_paste" />
        機器の資料の表（1行）
      </caption>
      <thead>
        <tr>
          <th scope="col">点</th>
          <th scope="col">型</th>
          <th scope="col">倍率</th>
          <th scope="col">単位</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{row.point}</th>
          <td>{row.type}</td>
          <td>
            <b>{row.scale}</b>
          </td>
          <td>{row.unit}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** The register list of the 確認 (step 3): the type is written there. */
function RegisterList() {
  return (
    <table class="rg-list">
      <caption>空調機の資料の表</caption>
      <thead>
        <tr>
          <th scope="col">点</th>
          <th scope="col">型</th>
          <th scope="col">倍率</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">還気温度（部屋から戻る空気）</th>
          <td>uint16（整数）・レジスタ1つ</td>
          <td>×0.1</td>
        </tr>
        <tr>
          <th scope="row">給気温度（吹き出す空気）</th>
          <td>float32（小数）・レジスタ2つ</td>
          <td>―</td>
        </tr>
      </tbody>
    </table>
  );
}

/** The device and its register (the whole number). `knob` adds −／＋ (触る only). */
function Device({ raw, knob }: { raw: number | null; knob?: ComponentChildren }) {
  return (
    <section class="rg-part rg-device" aria-label="機器（空調機）">
      <div class="rg-part-h">
        <Icon name="device_thermostat" />
        <b>機器（空調機）</b>
        <span>レジスタ 1つ（16ビット）</span>
      </div>
      <div class="rg-reg">
        <span class="rg-blab">レジスタの中身（整数）</span>
        <span class="rg-raw" data-testid="raw">
          {raw === null ? "？" : raw}
        </span>
      </div>
      {knob}
      <p class="rg-note">機器が送るのは、この整数だけです。</p>
    </section>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad rg-scene">
        <RegisterList />
      </div>
    );
  if (step === 4)
    return (
      <div class="wo-scene dr-pad rg-scene rg-flow">
        <Device raw={v.raw} />
        <DatasheetRow v={v} />
        <Gateway raw={v.raw} form="x01" unit={v.unit} />
      </div>
    );
  return (
    <div class="wo-scene dr-pad rg-scene">
      <div class="rg-row">
        <div class="rg-box">
          <span class="rg-blab">レジスタ</span>
          <span class="rg-raw">？</span>
        </div>
        <span class="rg-arrow" aria-hidden="true">
          ←
        </span>
        <span class="rg-tag">
          {v.point} {v.value}
          {v.unit}
        </span>
      </div>
    </div>
  );
}

/** The gateway: the scale it is set to, the formula and the value it sends. */
function Gateway({
  raw,
  form,
  unit,
  onForm,
}: {
  raw: number;
  form: Form;
  unit: string;
  onForm?: (f: Form) => void;
}) {
  return (
    <section class="rg-part rg-gw" aria-label="ゲートウェイ">
      <div class="rg-part-h">
        <Icon name="cloud_upload" />
        <b>ゲートウェイ</b>
        <span>倍率の設定</span>
      </div>
      {onForm && (
        <fieldset class="rg-forms" aria-label="ゲートウェイの倍率">
          {FORMS.map((f) => (
            <button key={f} type="button" class="rg-form" aria-pressed={form === f} onClick={() => onForm(f)}>
              {FORM_LABEL[f]}
            </button>
          ))}
        </fieldset>
      )}
      <div class="lcd rg-lcd">
        <div class="row">
          <span class="lbl">計算</span>
          <span class="val rg-formula" data-testid="formula">
            {formulaText(raw, form)}
            {unit}
          </span>
        </div>
        <div class="row">
          <span class="lbl">クラウドへ送る値</span>
          <span class="val" data-testid="reading">
            {readText(raw, form)}
            {unit}
          </span>
        </div>
      </div>
    </section>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = registerProgress(s.actions, v);
  const now = () => registerProgress(drillState(log.all(), unitId, REGISTER_VARIANTS, "").actions, v);
  const send = (raw: number, form: Form, edge?: "max" | "min") =>
    emit({
      type: "sim_action",
      variant_id: v.id,
      payload: { action: "register", raw, form, ...(edge ? { edge } : {}) },
    });
  const step = (dir: 1 | -1) => {
    const n = now();
    const next = n.raw + dir;
    if (next > REGISTER_MAX) return send(REGISTER_MAX, n.form, "max");
    if (next < 0) return send(0, n.form, "min");
    send(next, n.form);
  };
  const said = `レジスタは ${prog.raw}。ゲートウェイの倍率は ${FORM_LABEL[prog.form]} で、${formulaText(prog.raw, prog.form)}${v.unit} です。`;
  return (
    <div class="wo-scene dr-pad rg-scene rg-flow">
      <Device
        raw={prog.raw}
        knob={
          <Knob
            label="レジスタの整数"
            prevLabel="レジスタの整数を1減らす"
            nextLabel="レジスタの整数を1増やす"
            onPrev={() => step(-1)}
            onNext={() => step(1)}
          >
            <span class="dr-count">1ずつ変わります</span>
          </Knob>
        }
      />
      <p class="rg-down" aria-hidden="true">
        <Icon name="arrow_drop_down" />
        届くのは整数 {prog.raw} だけ
      </p>
      <DatasheetRow v={v} />
      <p class="rg-down" aria-hidden="true">
        <Icon name="arrow_drop_down" />
        倍率は資料を見て、人がゲートウェイに設定します
      </p>
      <Gateway raw={prog.raw} form={prog.form} unit={v.unit} onForm={(f) => send(now().raw, f)} />
      <p class="rg-edge" data-testid="edge">
        {prog.atEdge ? EDGE_TEXT[prog.atEdge] : ""}
      </p>
      <span class="vh" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = registerProgress(s.actions, v);
  return (
    <>
      <dl class="p1-points" aria-label="用語">
        {REGISTER_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {prog.reached} / {TASKS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {TASKS.map((t, i) => {
          const on = i < prog.reached;
          const tx = taskText(t, v);
          return (
            <li key={t} class={`${on ? "ok" : ""}${i === prog.reached ? " now" : ""}`} data-task={t}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{tx.title}</b>
                <span class="tx">{on ? tx.done : "上の絵で ためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<RegisterVariant>({
  sim: "register",
  variants: REGISTER_VARIANTS,
  nextPreviewUnit: "1-5",
  vars: registerVars,
  Stage,
  Touch,
  sheetTouch: registerSheetTouch,
  touchGate: (s) =>
    registerProgress(s.actions, s.variant).done
      ? { ok: true, hint: "3つともためしました" }
      : { ok: false, hint: "3つを順にためすと次へ進めます" },
});
