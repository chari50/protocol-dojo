import { AhuCutaway } from "../../parts/ahu";
import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import {
  ADDRESS_VARIANTS,
  type AddressVariant,
  COMPARED,
  type ComparedKey,
  isProtocol,
  nextProtocol,
  type PointAddress,
} from "./address-variants";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { type DrillState, drillState } from "./drill/state";

/** Unit 1-7 「番地で呼ぶか、名前で呼ぶか」: one knob switches between Modbus and BACnet. */

type P = DrillProps<AddressVariant>;

export function protocolState(s: DrillState<AddressVariant>): { current: ComparedKey; seen: ComparedKey[] } {
  let current: ComparedKey = "modbus";
  const seen: ComparedKey[] = ["modbus"];
  for (const a of s.actions) {
    if (a.action !== "protocol" || !isProtocol(a.protocol)) continue;
    current = a.protocol;
    if (!seen.includes(a.protocol)) seen.push(a.protocol);
  }
  return { current, seen };
}

function AddrCard({ a, base }: { a: PointAddress; base?: boolean }) {
  return (
    <div class={`ad-card${base ? " base" : " now"}`} data-protocol={a.key}>
      <div class="ad-card-h">
        <b>{a.name}</b>
        <span>{a.calls}</span>
        {base && <span class="ad-tag">基準</span>}
      </div>
      <dl>
        <dt>機器</dt>
        <dd>{a.device}</dd>
        <dt class="hot">
          値の場所<span class="ad-focus">注目</span>
        </dt>
        <dd class="hot">{a.place}</dd>
      </dl>
    </div>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene">
        <AhuCutaway view="sensor" />
        <span class="wo-cloudchip">
          <Icon name="sensors" />
          AHU-1 · <b>{v.point}</b>
        </span>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene">
        <div class="wo-strip-cap">
          AHU-1 · {v.point}（{v.pointId}）
        </div>
        <AhuCutaway view="full" alignEnd callout={false} />
      </div>
    );
  return (
    <div class="wo-scene dr-pad">
      <p class="ad-recap-cap">AHU-1 · {v.point}のアドレス</p>
      <ul class="ad-recap" aria-label="2つのプロトコルでのアドレス">
        {COMPARED.map((k) => (
          <li key={k}>
            <span class="n">{v.addresses[k].name}</span>
            <span class="a">{v.addresses[k].short}</span>
          </li>
        ))}
      </ul>
      <p class="ad-later">OPC UA と SNMP は、3-7・3-8 で学びます。</p>
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const { current } = protocolState(s);
  const a = v.addresses[current];
  const go = (dir: 1 | -1) => {
    // Read the log again so quick repeated taps never act on a stale render.
    const now = protocolState(drillState(log.all(), unitId, ADDRESS_VARIANTS, "")).current;
    emit({
      type: "sim_action",
      variant_id: v.id,
      payload: { action: "protocol", protocol: nextProtocol(now, dir) },
    });
  };
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>GW-1</span>
          <span class="proto">アドレス</span>
          <span class="ctl-leds" aria-hidden="true">
            <i />
            <i class="tx" />
          </span>
        </div>
        <div class="lcd ad-lcd">
          <div class="row" aria-hidden="true">
            <span class="lbl">{v.pointId}</span>
            <span>{a.name.toUpperCase()}</span>
          </div>
          <div class="row ad-addr" aria-hidden="true">
            <span class="val flip" key={current} data-testid="lcd-address">
              {a.short}
            </span>
          </div>
          <span class="vh" aria-live="polite" aria-atomic="true">
            {`${a.name}。${a.calls}は ${a.place}。`}
          </span>
        </div>
        <Knob
          label="プロトコル"
          prevLabel="前のプロトコル"
          nextLabel="次のプロトコル"
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        >
          <ol class="dr-dots" aria-hidden="true">
            {COMPARED.map((k) => (
              <li key={k} class={k === current ? "on" : ""}>
                {v.addresses[k].name}
              </li>
            ))}
          </ol>
        </Knob>
      </div>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const { current, seen } = protocolState(s);
  const a = v.addresses[current];
  return (
    <>
      <div class="ad-compare" data-testid="compare">
        <AddrCard a={v.addresses.modbus} base />
        <p class="ad-diff" aria-live="polite">
          <Icon name="trending_flat" />
          <span>
            <b>違い</b>
            {current === "modbus" ? v.addresses.modbus.diff : a.diff}
          </span>
        </p>
        {current !== "modbus" ? (
          <AddrCard a={a} />
        ) : (
          <p class="ad-empty">＋ を押して、BACnet と比べましょう。</p>
        )}
      </div>
      <div class="wo-tried-h">
        <span>比べたプロトコル</span>
        <span>
          {seen.length} / {COMPARED.length}
        </span>
      </div>
      <p class="ad-later">OPC UA と SNMP の指し方は、3-7・3-8 で学びます。</p>
    </>
  );
}

defineDrill<AddressVariant>({
  sim: "address",
  variants: ADDRESS_VARIANTS,
  nextPreviewUnit: "1-8",
  vars: (v) => ({
    point: v.point,
    point_id: v.pointId,
    doc: String(v.modbus.docAddress),
    wire: String(v.wire),
    object: v.object,
    device: String(v.bacnet.device),
  }),
  Stage,
  Touch,
  touchGate: (s) => {
    const n = protocolState(s).seen.length;
    return n === COMPARED.length
      ? { ok: true, hint: "2つとも比べました" }
      : { ok: false, hint: "BACnet も見ると次へ進めます" };
  },
});
