import { type ByteName, hex8, hex16, type Registers, registerBytes, type WordOrder } from "../../engine";
import { Icon } from "./Icon";
import "./controller.css";

interface Props {
  registers: Registers;
  /** First register's address as printed on the controller, e.g. 40001. */
  address?: number;
  order: WordOrder;
  /** Decoded value as the LCD shows it. */
  valueText: string;
  /** Whether the value makes sense as a temperature (shows ℃ instead of ?). */
  plausible: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** Read out to screen readers after every change. */
  say: string;
}

const NAMES: ByteName[] = ["A", "B", "C", "D"];

/**
 * Controller DDC-1 close-up: an LCD with the two registers and the combined value, and
 * −／＋ keys that change the word order. The four byte chips slide to their new places.
 */
export function Controller({
  registers,
  address = 40001,
  order,
  valueText,
  plausible,
  onPrev,
  onNext,
  say,
}: Props) {
  const bytes = registerBytes(registers);
  return (
    <div class="controller">
      <div class="ctl-head">
        <span>DDC-1</span>
        <span class="proto">Modbus TCP</span>
        <span class="ctl-leds" aria-hidden="true">
          <i />
          <i class="tx" />
        </span>
      </div>
      <div class="lcd">
        <div class="row" aria-hidden="true">
          <span class="reg">
            <i class="k1" />
            <span class="lbl">{address}</span>
            <span class="val">{hex16(registers[0])}</span>
          </span>
          <span class="reg">
            <i class="k2" />
            <span class="lbl">{address + 1}</span>
            <span class="val">{hex16(registers[1])}</span>
          </span>
        </div>
        <div class="row big">
          <span class="lbl" aria-hidden="true">
            RA-T
            <span class="ordl">
              ORDER{" "}
              <span class="val" key={order}>
                {order}
              </span>
            </span>
          </span>
          <span aria-hidden="true">
            <span class="val flip" key={`${order}-v`} data-testid="lcd-value">
              {valueText.toUpperCase()}
            </span>
            <span class={`u${plausible ? "" : " q"}`}>{plausible ? "℃" : "?"}</span>
          </span>
          <span class="vh" aria-live="polite" aria-atomic="true">
            {say}
          </span>
        </div>
      </div>
      <fieldset class="ctl-io" aria-label="ワード順">
        <button class="key" type="button" aria-label="前の並べ方" onClick={onPrev}>
          <Icon name="remove" />
        </button>
        <div class="rail" aria-hidden="true">
          <span class="sock s1" />
          <span class="sock s2" />
          {NAMES.map((n) => {
            const slot = order.indexOf(n);
            return (
              <div
                key={n}
                class={`byte ${n === "A" || n === "B" ? "r1" : "r2"}`}
                data-b={n}
                data-slot={slot}
                style={{ left: `calc(${slot} * ((100% - 6px) / 4) + ${slot > 1 ? 6 : 0}px + 2.5px)` }}
              >
                {hex8(bytes[n])}
                <small>{n}</small>
              </div>
            );
          })}
          <span class="sock-lab s1">前半ワード</span>
          <span class="sock-lab s2">後半ワード</span>
        </div>
        <button class="key" type="button" aria-label="次の並べ方" onClick={onNext}>
          <Icon name="add" />
        </button>
      </fieldset>
    </div>
  );
}
