import { allOn, bitWeight, numberToBits, toggleBit, toHexBytes } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { BITS, BITS_VARIANTS, type BitsVariant, BYTES, bitsProgress, bitsVars } from "./bits-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import "./intro.css";

/**
 * Unit 1-3 「ビット・バイト・16進数」: 16 switches in two bytes. Each tap records the new
 * value (sim_action `bits`); the decimal and hex readouts come from src/engine/bits.ts.
 */

type P = DrillProps<BitsVariant>;

/** Names used in the switches' accessible names (kept short and stable). */
const BYTE_NAMES = ["前のバイト", "後ろのバイト"] as const;
/** What is shown: the 確認 says the first byte is the upper one, so the picture says it too. */
const BYTE_LABELS = ["前のバイト（上位）", "後ろのバイト（下位）"] as const;

/** The 16 switches as a small picture (steps 1, 3 and 4). */
function Strip({ value }: { value: number }) {
  const sw = numberToBits(value, BITS);
  const hex = toHexBytes(value, BYTES);
  return (
    <div class="bt-strip" aria-hidden="true">
      {BYTE_NAMES.map((name, b) => (
        <div key={name} class="bt-sbyte">
          <span class="bt-bname">{BYTE_LABELS[b]}</span>
          <span class="bt-cells">
            {sw.slice(b * 8, b * 8 + 8).map((on, k) => (
              <i key={k} class={on ? "on" : ""}>
                {on ? "1" : "0"}
              </i>
            ))}
          </span>
          <span class="bt-shex">{hex.split(" ")[b]}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The switches to press: each byte is two rows of 4 (one hex digit per row), so every
 * switch is a 44px target even on a 320px phone.
 */
function Panel({ value, onToggle }: { value: number; onToggle: (index: number) => void }) {
  const sw = numberToBits(value, BITS);
  const hex = toHexBytes(value, BYTES).replace(/ /g, "");
  return (
    <div class="bt-panel">
      {BYTE_NAMES.map((name, b) => (
        <fieldset key={name} class="bt-byte" aria-label={`${name}（8ビット）`}>
          <span class="bt-bname">
            {BYTE_LABELS[b]}
            {b === 0 ? <small>いちばん右が 256</small> : null}
          </span>
          {[0, 1].map((nib) => (
            <div key={nib} class="bt-nib">
              <span class="bt-hex" aria-hidden="true">
                {hex[b * 2 + nib]}
              </span>
              {[0, 1, 2, 3].map((k) => {
                const i = b * 8 + nib * 4 + k;
                const on = Boolean(sw[i]);
                const w = bitWeight(BITS - 1 - i);
                return (
                  <button
                    key={k}
                    type="button"
                    class={`bt-sw${on ? " on" : ""}`}
                    aria-pressed={on}
                    onClick={() => onToggle(i)}
                  >
                    {/* The name starts with where the switch is; the visible 0/1 (and weight) follow (L-202). */}
                    <span class="vh">{`${name}の左から${nib * 4 + k + 1}番目のビット（重み ${w}）`}</span>
                    <span class="b">{on ? "1" : "0"}</span>
                    <span class="w">{w}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

function Readout({ value }: { value: number }) {
  return (
    <div class="lcd bt-lcd">
      <div class="row">
        <span class="lbl">10進数</span>
        <span class="val" data-testid="dec">
          {value}
        </span>
      </div>
      <div class="row">
        <span class="lbl">16進数</span>
        <span class="val" data-testid="hex">
          {toHexBytes(value, BYTES)}
        </span>
      </div>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  const value = step === 1 ? 0 : bitsProgress(s.actions, s.variant.targets).value;
  return (
    <div class="wo-scene dr-pad bt-scene">
      <Strip value={value} />
      <Readout value={value} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = bitsProgress(s.actions, v.targets);
  const set = (value: number) =>
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "bits", value } });
  const toggle = (i: number) => {
    const now = bitsProgress(drillState(log.all(), unitId, BITS_VARIANTS, "").actions, v.targets).value;
    set(toggleBit(now, BITS, i));
  };
  const goal = v.targetHex[prog.reached];
  return (
    <div class="wo-scene dr-pad bt-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>スイッチ 16個</span>
          <span class="proto">{goal ? `目標 ${goal}` : "目標を2つ作りました"}</span>
        </div>
        <Readout value={prog.value} />
        <Panel value={prog.value} onToggle={toggle} />
        <button type="button" class="btn bt-reset" onClick={() => set(0)} disabled={prog.value === 0}>
          全部 0 に戻す
        </button>
      </div>
      <span
        class="vh"
        aria-live="polite"
      >{`10進数で ${prog.value}、16進数で ${toHexBytes(prog.value, BYTES)} です。`}</span>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = bitsProgress(s.actions, v.targets);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        <div>
          <dt>ビット</dt>
          <dd>
            0 か 1
            かを表す、スイッチ1つ分です。行の中では、左へ1つ進むごとに重みが2倍になります。上の行は、すぐ下の行の16倍です。
          </dd>
        </div>
        <div>
          <dt>バイト</dt>
          <dd>ビット8つのまとまりです。0〜{allOn(8)} を表せます。</dd>
        </div>
        <div>
          <dt>10進数</dt>
          <dd>ふだん使う、0〜9 の10文字で数を書く書き方です。</dd>
        </div>
        <div>
          <dt>16進数</dt>
          <dd>
            0〜9 と
            A〜F（10〜15）の16文字で数を書く書き方です。ビット4つが1文字になるので、1バイトはちょうど2文字です。
          </dd>
        </div>
      </dl>
      <div class="wo-tried-h">
        <span>作る値</span>
        <span data-testid="target-count">
          {prog.reached} / {v.targets.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="作る値">
        {v.targetHex.map((h, i) => {
          const on = i < prog.reached;
          return (
            <li key={h} class={`${on ? "ok" : ""}${i === prog.reached ? " now" : ""}`}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>16進数で {h}</b>
                <span class="tx">
                  {on ? `10進数では ${v.targets[i]} です。` : "スイッチを押して作りましょう。"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<BitsVariant>({
  sim: "bits",
  variants: BITS_VARIANTS,
  nextPreviewUnit: "1-4",
  vars: bitsVars,
  Stage,
  Touch,
  touchGate: (s) =>
    bitsProgress(s.actions, s.variant.targets).done
      ? { ok: true, hint: "2つの値を作りました" }
      : { ok: false, hint: "目標の値を2つ作ると次へ進めます" },
  undecidable:
    "実は、この情報で決められます。資料に「前のバイトが上位」とあります。並び順が書かれていなければ、資料で確かめます。",
});
