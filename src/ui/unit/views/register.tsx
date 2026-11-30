import { toHexBytes } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  FORM_LABEL,
  FORMS,
  type Form,
  REGISTER_MAX,
  REGISTER_MAX_SCALED,
  REGISTER_VARIANTS,
  type RegisterVariant,
  readAs,
  registerProgress,
  registerVars,
  TASKS,
  type Task,
} from "./register-variants";
import "./intro.css";

/**
 * Unit 1-4 「レジスタに入る値・入らない値」: one register (a whole number 0–65535) read
 * at ×1 or ×0.1, and a float32 that takes two registers. Each change records the
 * register and the form (sim_action `register`); every reading comes from src/engine/scale.ts.
 */

type P = DrillProps<RegisterVariant>;

/** A register as a box with its whole number (and its two bytes in hex, from 1-3). */
function Box({ label, raw, dim }: { label: string; raw: number | null; dim?: boolean }) {
  return (
    <div class={`rg-box${dim ? " dim" : ""}`}>
      <span class="rg-blab">{label}</span>
      <span class="rg-raw">{raw === null ? "？" : raw}</span>
      <span class="rg-hex">{raw === null ? "16ビット" : toHexBytes(raw, 2)}</span>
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
          <th scope="row">還気温度</th>
          <td>整数（1レジスタ）</td>
          <td>×0.1</td>
        </tr>
        <tr>
          <th scope="row">給気温度</th>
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
  const reading = isFloat ? v.value : readAs(prog.raw, prog.form as Exclude<Form, "float">);
  const said = isFloat
    ? `float32 です。レジスタ2つ（${v.words[0]} と ${v.words[1]}）を組み合わせて ${v.value}${v.unit} と読みます。`
    : `レジスタは ${prog.raw}、倍率 ${FORM_LABEL[prog.form]} で ${reading}${v.unit} と読みます。`;
  return (
    <div class="wo-scene dr-pad rg-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>レジスタ</span>
          <span class="proto">0〜{REGISTER_MAX} の整数</span>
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
          {prog.atEdge === "max"
            ? `これ以上は入りません。レジスタ1つの最大は ${REGISTER_MAX} です。`
            : prog.atEdge === "min"
              ? "0 より小さい数は、この読み方では入りません。"
              : ""}
        </p>
      </div>
      <span class="vh" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

function taskText(t: Task, v: RegisterVariant): { title: string; done: string } {
  if (t === "make")
    return {
      title: `倍率 ×0.1 で、読む値を ${v.value}${v.unit} にする`,
      done: `レジスタには整数の ${v.raw} が入っています。${v.value} は入っていません。`,
    };
  if (t === "x1")
    return {
      title: "そのまま、倍率を ×1 に切り替える",
      done: `同じ ${v.raw} でも、×1 なら ${readAs(v.raw, "x1")}${v.unit} と読めてしまいます。倍率は、レジスタの中ではなく、機器のレジスタ表に書かれています。`,
    };
  return {
    title: "float32 に切り替える",
    done: `小数を 32ビットで表すので、レジスタを2つ使います。1つ目の ${v.words[0]} だけでは ${v.value} になりません。中のビットの決まりは 4-5 で学びます。`,
  };
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = registerProgress(s.actions, v);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        <div>
          <dt>レジスタ</dt>
          <dd>
            Modbus の機器が値を入れておく、16ビットの入れ物です。1つに入るのは 0〜{REGISTER_MAX} の整数です。
          </dd>
        </div>
        <div>
          <dt>倍率</dt>
          <dd>整数を読むときに掛ける数です。×0.1 なら、入る範囲は 0〜{REGISTER_MAX_SCALED} になります。</dd>
        </div>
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
  touchGate: (s) =>
    registerProgress(s.actions, s.variant).done
      ? { ok: true, hint: "3つともためしました" }
      : { ok: false, hint: "3つを順にためすと次へ進めます" },
});
