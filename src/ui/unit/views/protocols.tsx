import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CARDS,
  type CardKey,
  matchProgress,
  PROTO_KEYS,
  PROTO_ORDER,
  PROTOCOLS_VARIANTS,
  PROTOS,
  type ProtocolsVariant,
  type ProtoKey,
  protocolsVars,
  verdictText,
} from "./protocols-variants";
import "./intro.css";

/**
 * Unit 1-2 「現場の4つのことば」: match five device cards to the protocol they are most
 * often read with. The fifth card (メーカー独自の盤) speaks none of the four.
 */

type P = DrillProps<ProtocolsVariant>;

/** The five cards as small tiles, with the matched protocol when there is one. */
function Tiles({ matched, now }: { matched: Partial<Record<CardKey, ProtoKey>>; now?: CardKey | null }) {
  return (
    <ul class="pr-tiles" aria-label="現場の機器">
      {CARDS.map((c) => {
        const m = matched[c.key];
        return (
          <li key={c.key} class={`${m ? "ok" : ""}${now === c.key ? " now" : ""}`} data-card={c.key}>
            <b>{c.name}</b>
            <span class={m === "via" ? "pr-via" : "pr-proto"}>
              {m ? (PROTOS[m].tile ?? PROTOS[m].name) : "？"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const allMatched = () => Object.fromEntries(CARDS.map((c) => [c.key, c.best])) as Record<CardKey, ProtoKey>;

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles matched={step === 4 ? allMatched() : {}} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = matchProgress(s.actions);
  const card = prog.current;
  const pick = (k: ProtoKey) => {
    const now = matchProgress(drillState(log.all(), unitId, PROTOCOLS_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "match", card: now.key, pick: k },
    });
  };
  const fb = prog.last ? verdictText(prog.last.card, prog.last.pick) : "";
  const count = Object.keys(prog.matched).length;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles matched={prog.matched} now={card?.key} />
      {card ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="pr-card">
            <b>{card.name}</b>
            <span>{card.what}</span>
          </p>
          <fieldset class="pr-picks" aria-label={`${card.name}を読むことば`}>
            {PROTO_KEYS.map((k) => (
              <button key={k} type="button" class="pr-pick" onClick={() => pick(k)}>
                {PROTOS[k].name}
              </button>
            ))}
            {/* Not a fifth protocol: kept apart, in its own row. */}
            <span class="pr-or" aria-hidden="true">
              4つのどれでもないとき
            </span>
            <button type="button" class="pr-pick via" onClick={() => pick("via")}>
              {PROTOS.via.name}
            </button>
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            5つの機器を、すべて組み合わせました。
            <small>この単元では「ことば」と呼びますが、正式にはプロトコルと言います。</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="pr-fb">
        {fb}
      </p>
      <span class="vh" aria-live="polite">{`${CARDS.length} 台のうち ${count} 台を組み合わせました。`}</span>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = matchProgress(s.actions);
  const count = Object.keys(prog.matched).length;
  const used = new Set(Object.values(prog.matched));
  return (
    <>
      <p class="pr-def">
        <b>中央監視</b>
        ビルの設備の状態を、1か所の画面でまとめて見る装置です。管理室や防災センターに置かれます。
      </p>
      <div class="wo-tried-h">
        <span>組み合わせた機器</span>
        <span data-testid="match-count">
          {count} / {CARDS.length}
        </span>
      </div>
      <ul class="nc-list" aria-label="4つのことばと変換器">
        {PROTO_ORDER.map((k) => {
          const on = used.has(k);
          return (
            <li key={k} class={on ? "ok" : ""} data-proto={k}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{PROTOS[k].name}</b>
                <span class="tx">
                  {on ? `${PROTOS[k].by}。${PROTOS[k].where}。` : "合う機器を選ぶと、説明が出ます。"}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

defineDrill<ProtocolsVariant>({
  sim: "protocols",
  variants: PROTOCOLS_VARIANTS,
  nextPreviewUnit: "1-3",
  vars: protocolsVars,
  Stage,
  Touch,
  touchGate: (s) =>
    matchProgress(s.actions).done
      ? { ok: true, hint: "5つの機器を組み合わせました" }
      : { ok: false, hint: "5つの機器を組み合わせると次へ進めます" },
  undecidable:
    "実は、この情報で決められます。さっき組み合わせたとき、メーカー独自の盤がどう読めたかを思い出してください。",
});
