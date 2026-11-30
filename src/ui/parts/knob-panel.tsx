import { Icon } from "./Icon";
import "./controller.css";
import "./knob-panel.css";

interface Props {
  /** Top-left of the panel, e.g. "DDC-1". */
  device: string;
  /** e.g. "BACnet/IP". */
  proto: string;
  /** Small LCD line: left and right text. */
  line: [string, string];
  /** Big LCD line: label, value, unit. */
  big: { label: string; value: string; unit: string };
  /** The knob's settings, in order, as short text; `current` is the index shown. */
  options: readonly string[];
  current: number;
  /** What the knob is, e.g. "読む間隔". Used for the button names. */
  knobLabel: string;
  /** Button names when 「〜を下げる／上げる」 does not fit (e.g. 「前の変化」). */
  prevLabel?: string;
  nextLabel?: string;
  onPrev: () => void;
  onNext: () => void;
  /** Read out to screen readers after every change. */
  say: string;
}

/**
 * The controller panel with one knob: an LCD and −／＋ keys, and the knob's settings
 * in a row with the current one marked (by fill, a frame and bold text, not colour alone).
 * Same look as the word-order controller (controller.css).
 */
export function KnobPanel(p: Props) {
  const atStart = p.current <= 0;
  const atEnd = p.current >= p.options.length - 1;
  return (
    <div class="controller kp">
      <div class="ctl-head">
        <span>{p.device}</span>
        <span class="proto">{p.proto}</span>
        <span class="ctl-leds" aria-hidden="true">
          <i />
          <i class="tx" />
        </span>
      </div>
      <div class="lcd">
        <div class="row" aria-hidden="true">
          <span>{p.line[0]}</span>
          <span>{p.line[1]}</span>
        </div>
        <div class="row big">
          <span class="lbl" aria-hidden="true">
            {p.big.label}
          </span>
          <span aria-hidden="true">
            <span class="val flip" key={p.big.value} data-testid="lcd-value">
              {p.big.value}
            </span>
            {p.big.unit && <span class="u">{p.big.unit}</span>}
          </span>
          <span class="vh" aria-live="polite" aria-atomic="true">
            {p.say}
          </span>
        </div>
      </div>
      <fieldset class="ctl-io" aria-label={p.knobLabel}>
        <button
          class="key"
          type="button"
          aria-label={p.prevLabel ?? `${p.knobLabel}を下げる`}
          aria-disabled={atStart}
          onClick={() => !atStart && p.onPrev()}
        >
          <Icon name="remove" />
        </button>
        <ol class="kp-opts" aria-hidden="true">
          {p.options.map((o, i) => (
            <li key={o} class={i === p.current ? "on" : ""}>
              {o}
            </li>
          ))}
        </ol>
        <button
          class="key"
          type="button"
          aria-label={p.nextLabel ?? `${p.knobLabel}を上げる`}
          aria-disabled={atEnd}
          onClick={() => !atEnd && p.onNext()}
        >
          <Icon name="add" />
        </button>
      </fieldset>
    </div>
  );
}
