import { useState } from "preact/hooks";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  docLine,
  FORM_LABEL,
  MAX_ADDRESS,
  MBADDRESS_DONE,
  MBADDRESS_VARIANTS,
  MBADDRESS_WORDS,
  type MbAddressTask,
  type MbAddressVariant,
  mbaddressProgress,
  mbaddressReply,
  mbaddressSheetTouch,
  mbaddressVars,
  OUT_OF_RANGE,
  taskTitle,
} from "./mbaddress-variants";
import { fcText, TABLE_NAME } from "./mbtable-variants";
import "./intro.css";
import "./modbus.css";

/**
 * Unit 3-3 「40001は何番地？」: three documents that write a register in three ways (5 digits,
 * 6 digits, 0-based). The learner writes the request's address and reads; the device
 * answers with the named point, its neighbour, or exception 02. Each read is a sim_action
 * `read`; the numbers and replies come from src/engine/modbus-table.ts.
 */

type P = DrillProps<MbAddressVariant>;

/** One document line, as a sheet of paper. */
function Doc({ t, label }: { t: MbAddressTask; label: string }) {
  return (
    <div class="ma-doc">
      <span class="ma-dlab">{label}</span>
      <span class="ma-dline" data-testid="ma-doc">
        {docLine(t)}
      </span>
    </div>
  );
}

/** The documents of the 確認 (step 3), as the question states them. */
function CheckDocs() {
  return (
    <table class="rg-list">
      <caption>2つの資料</caption>
      <thead>
        <tr>
          <th scope="col">資料</th>
          <th scope="col">点</th>
          <th scope="col">書いてある番号</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">空調機 AHU-2</th>
          <td>給気温度の設定値</td>
          <td>40001</td>
        </tr>
        <tr>
          <th scope="row">空調機 AHU-2</th>
          <td>外気温度</td>
          <td>300003</td>
        </tr>
        <tr>
          <th scope="row">湿度計 HM-1（0始まり）</th>
          <td>湿度</td>
          <td>入力レジスタ アドレス 4</td>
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
      <div class="wo-scene dr-pad mb-scene">
        <CheckDocs />
      </div>
    );
  return (
    <div class="wo-scene dr-pad mb-scene">
      <Doc t={v.ask} label={`${v.device} の資料`} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = mbaddressProgress(s.actions, v);
  const task = prog.current;
  const [text, setText] = useState(prog.last ? String(prog.last.address) : "");
  const [bad, setBad] = useState(false);
  const read = () => {
    const now = mbaddressProgress(drillState(log.all(), unitId, MBADDRESS_VARIANTS, "").actions, v).reached;
    if (!v.tasks[now]) return;
    const n = Number(text.trim());
    if (text.trim() === "" || !Number.isInteger(n) || n < 0 || n > MAX_ADDRESS) {
      setBad(true);
      return;
    }
    setBad(false);
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "read", task: now, address: n } });
  };
  const fb = bad ? OUT_OF_RANGE : prog.last ? mbaddressReply(v, prog.last) : "";
  return (
    <div class="wo-scene dr-pad mb-scene">
      {task ? (
        <>
          <Doc t={task} label={`${v.device} の資料（${FORM_LABEL[task.form]}）`} />
          <div class="controller ma-ctl">
            <div class="ctl-head">
              <span>要求</span>
              <span class="proto" data-testid="ma-fc">
                機能コード {fcText(task.functionCode)}（{TABLE_NAME[task.table]}）
              </span>
            </div>
            <div class="ma-row">
              <label class="ma-lab" for="ma-addr">
                要求のアドレス
              </label>
              <input
                id="ma-addr"
                class="ma-in"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={text}
                onInput={(e) => setText((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") read();
                }}
              />
              <button type="button" class="btn solid ma-read" onClick={read}>
                読む
              </button>
            </div>
          </div>
        </>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            3つの書き方の資料を、要求のアドレスに直して読みました。
            <small>{MBADDRESS_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="ma-fb">
        {fb}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = mbaddressProgress(s.actions, v);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {MBADDRESS_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {prog.reached} / {v.tasks.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {v.tasks.map((t, i) => {
          const on = i < prog.reached;
          return (
            <li
              key={t.form}
              class={`${on ? "ok" : ""}${i === prog.reached ? " now" : ""}`}
              data-task={t.form}
            >
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{taskTitle(t)}</b>
                <span class="tx">
                  {on ? `要求のアドレスは ${t.address} でした。` : "要求のアドレスを入れて、読みましょう。"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<MbAddressVariant>({
  sim: "mbaddress",
  variants: MBADDRESS_VARIANTS,
  nextPreviewUnit: "4-4",
  vars: mbaddressVars,
  Stage,
  Touch,
  sheetTouch: mbaddressSheetTouch,
  touchGate: (s) =>
    mbaddressProgress(s.actions, s.variant).done
      ? { ok: true, hint: "3つの資料を読みました" }
      : { ok: false, hint: "3つの資料を読むと次へ進めます" },
});
