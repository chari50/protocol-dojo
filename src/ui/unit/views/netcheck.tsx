import { Icon, type IconName } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { type DrillState, drillState } from "./drill/state";
import { CHECKS, type CheckKey, NETCHECK_VARIANTS, type NetcheckVariant } from "./netcheck-variants";

/** Unit 1-4 「現場ネットに繋ぐ前の3点」: one knob ticks the three checks in order. */

type P = DrillProps<NetcheckVariant>;

export function checkCount(s: DrillState<NetcheckVariant>): { count: number; max: number } {
  let count = 0;
  let max = 0;
  for (const a of s.actions) {
    if (a.action !== "checks" || typeof a.count !== "number" || !Number.isInteger(a.count)) continue;
    count = Math.min(CHECKS.length, Math.max(0, a.count));
    max = Math.max(max, count);
  }
  return { count, max };
}

const DEVICES = ["DDC-1", "DDC-2", "VAV-3", "照明盤", "古いDDC", "UPS-1"] as const;

/**
 * The site network: the gateway on the left, six devices on one line. `reach` says where
 * a Who-Is goes: every device (broadcast), only the one asked (unicast), or nowhere yet.
 */
function NetDiagram({
  v,
  plugged,
  reach,
  readonly,
}: {
  v: NetcheckVariant;
  plugged: boolean;
  reach: "all" | "one" | "none";
  readonly: boolean;
}) {
  const x0 = 104;
  const gap = 56;
  return (
    <div class="nc-net">
      <svg viewBox="0 0 420 150" role="img" aria-label={netLabel(v, plugged, reach, readonly)}>
        <rect x="8" y="10" width="404" height="132" rx="14" class="nc-zone" />
        <text x="20" y="30" class="nc-zlab">
          現場ネット {v.net}
        </text>
        <line x1="40" y1="96" x2="404" y2="96" class="nc-bus" />
        <g class={plugged ? "" : "nc-unplugged"}>
          <line x1="40" y1="96" x2="40" y2="74" class="nc-drop" />
          <rect x="14" y="48" width="52" height="28" rx="6" class="nc-gw" />
          <text x="40" y="66" class="nc-dlab strong">
            GW-1
          </text>
        </g>
        {DEVICES.map((d, i) => {
          const x = x0 + i * gap;
          const hit = reach === "all" || (reach === "one" && i === 0);
          return (
            <g key={d} class={hit ? "nc-hit" : ""}>
              {hit && plugged && (
                <path d={`M66 58 Q ${(66 + x) / 2} ${40 - i * 3} ${x} 106`} class="nc-ray" />
              )}
              <line x1={x} y1="96" x2={x} y2="108" class="nc-drop" />
              <rect x={x - 25} y="108" width="50" height="24" rx="5" class="nc-dev" />
              <text x={x} y="124" class="nc-dlab">
                {d}
              </text>
            </g>
          );
        })}
        {readonly && (
          <g class="nc-ro">
            <rect x="252" y="15" width="150" height="24" rx="12" />
            <text x="327" y="31">
              書き込みは送らない
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function netLabel(v: NetcheckVariant, plugged: boolean, reach: string, readonly: boolean): string {
  if (!plugged) return `ゲートウェイはまだ現場ネット ${v.net} につないでいません。`;
  const r =
    reach === "all"
      ? `${v.broadcast} 宛てのブロードキャストは、${v.net} の全機器（最大 ${v.hosts} 台）に届きます。`
      : reach === "one"
        ? "問い合わせは、許可された1台だけに送ります。"
        : "";
  return `ゲートウェイは現場ネット ${v.net} につながっています。${r}${readonly ? "書き込みは送りません。" : ""}`;
}

const CHECK_TEXT: Record<CheckKey, { icon: IconName; title: string; lcd: string }> = {
  permit: { icon: "verified_user", title: "許可", lcd: "PERMIT" },
  readonly: { icon: "edit_off", title: "書き込み禁止", lcd: "WRITE" },
  broadcast: { icon: "sensors", title: "ブロードキャストの範囲", lcd: "BCAST" },
};

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad">
        <NetDiagram v={v} plugged={false} reach="none" readonly={false} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad">
        <NetDiagram v={v} plugged reach="all" readonly={false} />
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <NetDiagram v={v} plugged reach="one" readonly />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const { count } = checkCount(s);
  const go = (dir: 1 | -1) => {
    const now = checkCount(drillState(log.all(), unitId, NETCHECK_VARIANTS, "")).count;
    const next = Math.min(CHECKS.length, Math.max(0, now + dir));
    if (next === now) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "checks", count: next } });
  };
  const done = (i: number) => i < count;
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>GW-1</span>
          <span class="proto">つなぐ前の確認</span>
          <span class="ctl-leds" aria-hidden="true">
            <i />
          </span>
        </div>
        <div class="lcd nc-lcd" aria-hidden="true">
          {CHECKS.map((k, i) => (
            <div class="row" key={k}>
              <span class="lbl">{CHECK_TEXT[k].lcd}</span>
              <span class={done(i) ? "val flip" : "val"} key={`${k}-${done(i)}`}>
                {done(i) ? "OK" : "--"}
              </span>
            </div>
          ))}
        </div>
        <Knob
          label="確かめたこと"
          prevLabel="1つ戻す"
          nextLabel="次を確かめる"
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        >
          <span class="dr-count" data-testid="check-count">
            確認 <b>{count}</b> / {CHECKS.length}
          </span>
          <span class="vh" aria-live="polite">{`3点のうち ${count} 点を確かめました。`}</span>
        </Knob>
      </div>
      <NetDiagram v={v} plugged={count >= 1} reach={count >= 3 ? "one" : "all"} readonly={count >= 2} />
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const { count } = checkCount(s);
  const body: Record<CheckKey, string> = {
    permit: "設備の管理者に、つなぐ日時・つなぐ機器・読む点を伝えて、許可をもらいます。",
    readonly:
      "読むだけの設定にします。BACnet の WriteProperty、Modbus の書き込み、SNMP の SET、OPC UA の Write は使いません。",
    broadcast: `${v.broadcast} 宛ての Who-Is は、${v.net} の全機器（最大 ${v.hosts} 台）に届きます。出してよいか、どこまでかを確かめます。`,
  };
  return (
    <ol class="nc-list" aria-label="つなぐ前の3点">
      {CHECKS.map((k, i) => {
        const on = i < count;
        const now = i === count;
        return (
          <li key={k} class={`${on ? "ok" : ""}${now ? " now" : ""}`} data-check={k}>
            <span class="mk">
              <Icon name={on ? "check_circle-fill" : CHECK_TEXT[k].icon} />
            </span>
            <span>
              <b>
                {i + 1}. {CHECK_TEXT[k].title}
                {now && <span class="ad-focus">次</span>}
              </b>
              <span class="tx">{body[k]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

defineDrill<NetcheckVariant>({
  sim: "netcheck",
  variants: NETCHECK_VARIANTS,
  nextPreviewUnit: "2-1",
  vars: (v) => ({ net: v.net, broadcast: v.broadcast, hosts: String(v.hosts) }),
  Stage,
  Touch,
  touchGate: (s) =>
    checkCount(s).max === CHECKS.length
      ? { ok: true, hint: "3点とも確かめました" }
      : { ok: false, hint: "3点を順に確かめると次へ進めます" },
  undecidable: "実は、この情報で決められます。さっき確かめた3点を、手順の順番と見比べてください。",
});
