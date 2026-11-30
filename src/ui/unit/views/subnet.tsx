import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  DEVICE_HOSTS,
  GW_HOST,
  PREFIXES,
  type Prefix,
  reach,
  SUBNET_VARIANTS,
  type SubnetVariant,
  subnetProgress,
  subnetVars,
} from "./subnet-variants";
import "./intro.css";

/**
 * Unit 1-5 「IPアドレスと届く範囲」: the gateway and five devices on one wire. Switch the
 * subnet between /24 and /26, send a broadcast, and see which devices it reaches. Each
 * switch and send is a sim_action `subnet`; who is reached comes from src/engine/broadcast.ts.
 */

type P = DrillProps<SubnetVariant>;

/** The wire: the gateway on the left and five devices; `shown` lights the reached ones. */
function Wire({ base, prefix, shown }: { base: string; prefix: Prefix | null; shown: boolean }) {
  const r = prefix ? reach(base, prefix) : null;
  const x0 = 116;
  const gap = 66;
  const label = r
    ? shown
      ? `ゲートウェイ ${base}.${GW_HOST} のサブネットは ${r.net}。放送の宛先 ${r.broadcast} に送ると、${r.devices
          .filter((d) => d.hit)
          .map((d) => d.ip)
          .join("・")} に届き、${
          r.devices
            .filter((d) => !d.hit)
            .map((d) => d.ip)
            .join("・") || "なし"
        } には届きません。`
      : `ゲートウェイ ${base}.${GW_HOST} のサブネットは ${r.net}。まだ放送を送っていません。`
    : `ゲートウェイ ${base}.${GW_HOST} と、5台の機器が同じ線につながっています。`;
  return (
    <div class="nc-net">
      <svg viewBox="0 0 450 150" role="img" aria-label={label}>
        <rect x="8" y="10" width="434" height="132" rx="14" class="nc-zone" />
        <text x="20" y="30" class="nc-zlab">
          {r ? `サブネット ${r.net}` : `${base}.…`}
        </text>
        <line x1="40" y1="96" x2="434" y2="96" class="nc-bus" />
        <line x1="40" y1="96" x2="40" y2="74" class="nc-drop" />
        <rect x="10" y="48" width="60" height="28" rx="6" class="nc-gw" />
        <text x="40" y="66" class="nc-dlab strong">
          GW .{GW_HOST}
        </text>
        {DEVICE_HOSTS.map((h, i) => {
          const x = x0 + i * gap;
          const d = r?.devices[i];
          const hit = shown && d?.hit === true;
          const miss = shown && d?.hit === false;
          return (
            <g key={h} class={`${hit ? "nc-hit" : ""}${miss ? " sn-miss" : ""}`}>
              {hit && <path d={`M70 58 Q ${(70 + x) / 2} ${40 - i * 3} ${x} 106`} class="nc-ray" />}
              <line x1={x} y1="96" x2={x} y2="108" class="nc-drop" />
              <rect x={x - 27} y="108" width="54" height="24" rx="5" class="nc-dev" />
              <text x={x} y="124" class="nc-dlab">
                .{h}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad sn-scene">
      <Wire base={v.base} prefix={step === 1 ? null : step === 3 ? 26 : 24} shown={step === 4} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = subnetProgress(s.actions);
  const r = reach(v.base, prog.prefix);
  const now = () => subnetProgress(drillState(log.all(), unitId, SUBNET_VARIANTS, "").actions);
  const send = (prefix: Prefix, broadcast: boolean) =>
    emit({
      type: "sim_action",
      variant_id: v.id,
      payload: { action: "subnet", prefix, ...(broadcast ? { send: true } : {}) },
    });
  const shown = prog.sentAt === prog.prefix;
  const hit = r.devices.filter((d) => d.hit).length;
  return (
    <div class="wo-scene dr-pad sn-scene">
      <div class="controller">
        <div class="ctl-head">
          <span>GW {`${v.base}.${GW_HOST}`}</span>
          <span class="proto">サブネットの長さ</span>
        </div>
        <fieldset class="sn-prefix" aria-label="サブネットの長さ">
          {PREFIXES.map((x) => (
            <button
              key={x}
              type="button"
              class="rg-form"
              aria-pressed={prog.prefix === x}
              onClick={() => {
                if (now().prefix !== x) send(x, false);
              }}
            >
              /{x}
            </button>
          ))}
        </fieldset>
        <div class="lcd sn-lcd">
          <div class="row">
            <span class="lbl">範囲</span>
            <span class="val" data-testid="net">
              {r.net}
            </span>
          </div>
          <div class="row">
            <span class="lbl">放送の宛先</span>
            <span class="val" data-testid="bcast">
              {r.broadcast}
            </span>
          </div>
          <div class="row">
            <span class="lbl">最大</span>
            <span class="val" data-testid="hosts">
              {r.hosts}台
            </span>
          </div>
        </div>
        <button type="button" class="btn solid sn-send" onClick={() => send(now().prefix, true)}>
          <Icon name="sensors" />
          放送を送る
        </button>
      </div>
      <Wire base={v.base} prefix={prog.prefix} shown={shown} />
      <p class="sn-fb" data-testid="sn-fb" aria-live="polite">
        {shown ? `/${prog.prefix} では、5台のうち ${hit}台に届きました。` : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = subnetProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        <div>
          <dt>IPアドレス</dt>
          <dd>
            ネットにつながる機械1台ごとの住所です。この画面の機器は {v.base}. のあとの数だけが違います。
          </dd>
        </div>
        <div>
          <dt>サブネット</dt>
          <dd>
            同じネットとみなす住所の範囲です。/
            のあとの数は、住所の頭の何ビットがそろっているかを表します。数が大きいほど、範囲はせまくなります。
          </dd>
        </div>
        <div>
          <dt>放送</dt>
          <dd>
            ブロードキャストとも言います。範囲のいちばん後ろの住所（放送の宛先）に1回送ると、同じサブネットの全部の機器に届きます。
          </dd>
        </div>
      </dl>
      <div class="wo-tried-h">
        <span>放送を送った長さ</span>
        <span data-testid="sent-count">
          {prog.sent.length} / {PREFIXES.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="放送を送った長さ">
        {PREFIXES.map((x) => {
          const on = prog.sent.includes(x);
          const r = reach(v.base, x);
          const hit = r.devices.filter((d) => d.hit);
          return (
            <li key={x} class={`${on ? "ok" : ""}${!on && prog.prefix === x ? " now" : ""}`} data-prefix={x}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>/{x} で放送を送る</b>
                <span class="tx">
                  {on
                    ? `範囲は ${r.net}（最大 ${r.hosts}台）。届いたのは ${hit.map((d) => `.${d.host}`).join("・")} です。`
                    : `/${x} に切り替えて、「放送を送る」を押しましょう。`}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<SubnetVariant>({
  sim: "subnet",
  variants: SUBNET_VARIANTS,
  nextPreviewUnit: "1-6",
  vars: subnetVars,
  Stage,
  Touch,
  touchGate: (s) =>
    subnetProgress(s.actions).done
      ? { ok: true, hint: "2つの長さで放送を送りました" }
      : { ok: false, hint: "/24 と /26 で放送を送ると次へ進めます" },
});
