import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  EDGE_TEXT,
  FORM_LABEL,
  FORMS,
  type Form,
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

/**
 * Unit 1-4 「レジスタと小数」: one register (16 bits, read as a whole number 0–65535)
 * read at ×1 or ×0.1, and a float32 that takes two registers. Each change records the
 * register and the form (sim_action `register`); every reading comes from src/engine/scale.ts.
 */

type P = DrillProps<RegisterVariant>;

/** A register as a box with its whole number. */
function Box({ label, raw }: { label: string; raw: number | null }) {
  return (
    <div class="rg-box">
      <span class="rg-blab">{label}</span>
      <span class="rg-raw">{raw === null ? "？" : raw}</span>
    </div>
  );
}

/** The register list of the 確認 (step 3): the type is written there. */
function RegisterList() {
  return (
    <table class="rg-list">
      <caption>空調機のレジスタ表</caption>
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
          <td>整数（1レジスタ）</td>
          <td>×0.1</td>
        </tr>
        <tr>
          <th scope="row">給気温度（吹き出す空気）</th>
          <td>float32（2レジスタ）</td>
          <td>―</td>
        </tr>
      </tbody>
    </table>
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
  return (
    <div class="wo-scene dr-pad rg-scene">
      <div class="rg-row">
        <Box label="レジスタ" raw={step === 1 ? null : v.raw} />
        <span class="rg-arrow" aria-hidden="true">
          {step === 1 ? "←" : "×0.1 →"}
        </span>
        <span class="rg-tag">
          {v.what} {v.value}
          {v.unit}
        </span>
      </div>
    </div>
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
    if (n.form === "float") return;
    const next = n.raw + dir;
    if (next > REGISTER_MAX) return send(REGISTER_MAX, n.form, "max");
    if (next < 0) return send(0, n.form, "min");
    send(next, n.form);
  };
  const isFloat = prog.form === "float";
  const reading = isFloat ? String(v.value) : readText(prog.raw, prog.form as Exclude<Form, "float">);
  const said = isFloat
    ? `float32 です。レジスタ2つ（${v.words[0]} と ${v.words[1]}）を組み合わせて ${v.value}${v.unit} と読みます。`
    : `レジスタは ${prog.raw}、倍率 ${FORM_LABEL[prog.form]} で ${reading}${v.unit} と読みます。`;
  return (
    <div class="wo-scene dr-pad rg-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>レジスタ</span>
          <span class="proto">16ビットの入れ物</span>
        </div>
        <div class="rg-row">
          {isFloat ? (
            <>
              <Box label="1つ目" raw={v.words[0]} />
              <Box label="2つ目" raw={v.words[1]} />
            </>
          ) : (
            <Box label="レジスタ" raw={prog.raw} />
          )}
        </div>
        <div class="lcd rg-lcd">
          <div class="row">
            <span class="lbl">読む値</span>
            <span class="val" data-testid="reading">
              {reading}
              {v.unit}
            </span>
          </div>
        </div>
        <Knob
          label="レジスタの整数"
          prevLabel="レジスタの整数を1減らす"
          nextLabel="レジスタの整数を1増やす"
          onPrev={() => step(-1)}
          onNext={() => step(1)}
        >
          <span class="dr-count">
            {isFloat ? (
              "float32 では使いません"
            ) : (
              <>
                整数 <b data-testid="raw">{prog.raw}</b>
              </>
            )}
          </span>
        </Knob>
        <fieldset class="rg-forms" aria-label="読み方">
          {FORMS.map((f) => (
            <button
              key={f}
              type="button"
              class="rg-form"
              aria-pressed={prog.form === f}
              onClick={() => send(now().raw, f)}
            >
              {FORM_LABEL[f]}
            </button>
          ))}
        </fieldset>
        <p class="rg-edge" data-testid="edge">
          {prog.atEdge ? EDGE_TEXT[prog.atEdge] : ""}
        </p>
      </div>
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
      <dl class="p1-points" aria-label="ことば">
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
                <span class="tx">{on ? tx.done : "制御盤で ためしましょう。"}</span>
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
