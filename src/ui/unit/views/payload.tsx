import { useState } from "preact/hooks";
import { findTerm, glossary, learnedEntries, learnedThemes } from "../../../core/glossary";
import { type PayloadField, payloadJson } from "../../../engine";
import { ExportPanel } from "../../glossary/ExportPanel";
import { AhuCutaway } from "../../parts/ahu";
import { BuildingCutaway, SEGMENT_LABELS } from "../../parts/building";
import { ControllerCabinet } from "../../parts/controller-cabinet";
import { Icon } from "../../parts/Icon";
import { useEvents, useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { type DrillState, drillState } from "./drill/state";
import { ADD_ORDER, fieldsFor, PAYLOAD_VARIANTS, type PayloadVariant } from "./payload-variants";

/** Unit 1-6 「1点をクラウドまで通す」: one knob adds or removes payload fields. */

type P = DrillProps<PayloadVariant>;

export function fieldCount(s: DrillState<PayloadVariant>): { count: number; max: number } {
  let count = 1;
  let max = 1;
  for (const a of s.actions) {
    if (a.action !== "fields" || typeof a.count !== "number" || !Number.isInteger(a.count)) continue;
    count = fieldsFor(a.count).length;
    max = Math.max(max, count);
  }
  return { count, max };
}

const ALL = ADD_ORDER.length;

function Json({ v, fields, fresh }: { v: PayloadVariant; fields: PayloadField[]; fresh?: PayloadField }) {
  const lines = payloadJson(v.payload, fields).split("\n");
  return (
    <figure class="wo-json dr-json" data-testid="payload">
      <figcaption class="cap">クラウドへ送るデータ</figcaption>
      {lines.map((l, i) => {
        const key = /^\s*"(\w+)"/.exec(l)?.[1];
        return (
          <span key={`${i}-${l}`} class={`ln${key && key === fresh ? " nw" : ""}`}>
            {l}
            {key && key === fresh ? <span class="nwtag"> ← ふえた</span> : null}
            {"\n"}
          </span>
        );
      })}
    </figure>
  );
}

function Route({ open }: { open: boolean }) {
  return (
    <ol class="dr-route" aria-label={open ? "5区間中1区間開通" : "5区間中0区間開通"}>
      {SEGMENT_LABELS.map((l, i) => (
        <li key={l} class={i === 0 && open ? "open" : i === 0 ? "now" : ""}>
          <span class="no">{i + 1}</span>
          {l}
          {i === 0 && open && <b>開通</b>}
        </li>
      ))}
    </ol>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene">
        <ControllerCabinet value={v.shown} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene">
        <div class="wo-strip-cap">
          AHU-1 · {v.point}（{v.pointId}）
          <br />
          ゲートウェイが読んだ時刻 {v.clock}
        </div>
        <AhuCutaway view="full" alignEnd callout={false} />
      </div>
    );
  return (
    <div class="wo-scene dr-bld">
      <BuildingCutaway
        opened={[true, false, false, false, false]}
        current={2}
        summary="5区間中1区間開通。現場からゲートウェイまでの1区間目が通りました。"
      />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const { count } = fieldCount(s);
  const fields = fieldsFor(count);
  const go = (dir: 1 | -1) => {
    const now = fieldCount(drillState(log.all(), unitId, PAYLOAD_VARIANTS, "")).count;
    const next = Math.min(ALL, Math.max(1, now + dir));
    if (next === now) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "fields", count: next } });
  };
  const fresh = count > 1 ? fields[count - 1] : undefined;
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>GW-1</span>
          <span class="proto">送るデータ</span>
          <span class="ctl-leds" aria-hidden="true">
            <i />
            <i class="tx" />
          </span>
        </div>
        <Json v={v} fields={fields} fresh={fresh} />
        <Knob
          label="送る項目"
          prevLabel="項目を減らす"
          nextLabel="項目を足す"
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        >
          <span class="dr-count" data-testid="field-count">
            項目 <b>{count}</b> / {ALL}
          </span>
          <span class="vh" aria-live="polite">{`送る項目は ${fields.join("、")} の ${count} つです。`}</span>
        </Knob>
      </div>
      <Route open={count === ALL} />
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const fields = fieldsFor(fieldCount(s).count);
  const has = (f: PayloadField) => fields.includes(f);
  const rows: { f: PayloadField; q: string; a: string }[] = [
    { f: "point_id", q: "どの点か", a: `${v.pointId}（AHU-1 の${v.point}）` },
    { f: "value", q: "値", a: v.shown },
    { f: "unit", q: "単位", a: `${v.unit}（${v.unitLabel}）` },
    { f: "ts", q: "いつの値か", a: `${v.ts}（ゲートウェイが読んだ時刻）` },
  ];
  return (
    <>
      <div class="wo-tried-h">
        <span>クラウドで分かること</span>
        <span>
          {fields.length} / {ALL}
        </span>
      </div>
      <ul class="wo-tried dr-know" aria-label="クラウドで分かること">
        {rows.map((r) => (
          <li key={r.f} class={has(r.f) ? "ok" : "unseen"} data-field={r.f}>
            <span class="o">{r.q}</span>
            <span class="v">{has(r.f) ? r.a : "わからない"}</span>
            <span class="m">
              <Icon name={has(r.f) ? "check_circle-fill" : "help"} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** First 「AIに渡す」: a guided version of the glossary's export panel. */
function ExportGuide() {
  const events = useEvents();
  const [open, setOpen] = useState(false);
  const learned = learnedEntries(events, findTerm);
  return (
    <section class="dr-guide" aria-labelledby="dr-guide-h">
      <h3 id="dr-guide-h">
        <Icon name="smart_toy" />
        はじめての「AIに渡す」
      </h3>
      <p>
        いままでに覚えた用語 {learned.length} 語を、AIに守ってほしい規則つきの文にできます。PC の CLAUDE.md
        に貼ると、AIが同じ誤りをしにくくなります。
      </p>
      <ol>
        <li>書き出す範囲を確かめます（学んだテーマが選ばれています）。</li>
        <li>「共有する」か「コピーする」を押します。</li>
        <li>PC で CLAUDE.md を開いて、貼り付けます。</li>
      </ol>
      {open ? (
        <ExportPanel all={glossary} defaultThemes={learnedThemes(learned)} />
      ) : (
        <button type="button" class="btn" onClick={() => setOpen(true)}>
          <Icon name="share" />
          書き出してみる
        </button>
      )}
      <p class="dr-guide-note">あとで、用語集の画面からも同じように書き出せます。</p>
    </section>
  );
}

defineDrill<PayloadVariant>({
  sim: "payload",
  variants: PAYLOAD_VARIANTS,
  nextPreviewUnit: "1-7",
  vars: (v) => ({
    point: v.point,
    point_id: v.pointId,
    value: v.shown,
    unit: v.unit,
    ts: v.ts,
    clock: v.clock,
  }),
  Stage,
  Touch,
  touchGate: (s) =>
    fieldCount(s).max === ALL
      ? { ok: true, hint: "1区間目が開通しました" }
      : { ok: false, hint: "4つの項目をそろえると次へ進めます" },
  undecidable:
    "実は、この情報で決められます。さっき項目を足したとき、クラウドで分かったことを思い出してください。",
  AfterTerm: ExportGuide,
});
