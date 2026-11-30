import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  cardOf,
  SERVICE_CARDS,
  SIDE_NAME,
  SORT_DONE,
  SORT_VARIANTS,
  SORT_WORDS,
  type SortSide,
  type SortVariant,
  sortFeedback,
  sortProgress,
  sortSheetStage,
  sortSheetTouch,
  sortVars,
} from "./sort-variants";
import "./intro.css";
import "./safety.css";

/**
 * Unit 8-3 「書き込みを提案するAIを見抜く」: one card at a time, sorted into 「読む」 or
 * 「書く・相手を動かす」 from the protocol and the service name only. What the standard
 * says it does is shown after a pick: in the card after a wrong one, in the reply after a
 * right one (L-056). Each pick is a sim_action `sort`.
 */

type P = DrillProps<SortVariant>;

const SIDES: readonly SortSide[] = ["read", "write"];

function Tiles({ sorted, now }: { sorted: readonly string[]; now?: string }) {
  return (
    <ul class="pr-tiles sf-tiles sf-svc" aria-label="振り分けるやりとり">
      {SERVICE_CARDS.map((c) => {
        const on = sorted.includes(c.key);
        return (
          <li
            key={c.key}
            class={`${on ? "ok" : ""}${now === c.key ? " now" : ""}${on && c.side === "write" ? " sf-w" : ""}`}
            data-card={c.key}
          >
            <span class="ro-who">{c.proto}</span>
            <b>{c.name.replace(/^機能コード /, "")}</b>
            <span class="pr-proto">{on ? SIDE_NAME[c.side] : "？"}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** 予想: the service the question asks about, by name only. */
function Asked({ p }: { p: P }) {
  const c = cardOf(p.s.variant.card);
  return (
    <div class="sf-asked">
      <small>{c.proto}</small>
      <b>{c.name}</b>
      <span>読む？ 書く・相手を動かす？</span>
    </div>
  );
}

/** 確認: how many of each kind were sorted. */
function Summary() {
  return (
    <ul class="sf-sum" aria-label="振り分けた結果">
      {SIDES.map((side) => (
        <li key={side} class={side === "write" ? "sf-w" : ""}>
          <Icon name={side === "write" ? "edit" : "visibility"} />
          <b>{SIDE_NAME[side]}</b>
          <span>{SERVICE_CARDS.filter((c) => c.side === side).length}枚</span>
        </li>
      ))}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad sf-scene">
        <Asked p={p} />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  return (
    <div class="wo-scene dr-pad sf-scene">
      <Summary />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = sortProgress(s.actions);
  const card = prog.current;
  const pick = (side: SortSide) => {
    const now = sortProgress(drillState(log.all(), unitId, SORT_VARIANTS, "").actions).current;
    if (!now) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "sort", card: now.key, pick: side },
    });
  };
  const fb = prog.last ? sortFeedback(prog.last) : "";
  /** A wrong pick on this card shows what it does, so the second pick is made from it. */
  const shown = card !== null && prog.last !== null && !prog.last.right && prog.last.card.key === card.key;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles sorted={prog.sorted} now={card?.key} />
      {card ? (
        <div class="pr-ask">
          <p class="pr-card sf-card" data-testid="sv-card">
            <small>{card.proto}</small>
            <b>{card.name}</b>
            {shown ? <span>何をするか: {card.does}</span> : <span>何をするか: 選ぶと出ます</span>}
          </p>
          <fieldset class="pr-picks" aria-label={`${card.name}の振り分け先`}>
            {SIDES.map((side) => (
              <button key={side} type="button" class="pr-pick" onClick={() => pick(side)}>
                {SIDE_NAME[side]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            {SERVICE_CARDS.length}枚を振り分けました。
            <small>{SORT_DONE}</small>
          </span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="sv-fb">
        {fb}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = sortProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SORT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>振り分けたやりとり</span>
        <span data-testid="sort-count">
          {prog.sorted.length} / {SERVICE_CARDS.length}
        </span>
      </div>
    </>
  );
}

/** 用語と完了: how the product this course follows keeps write services out. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、書き込みサービスを持たない作りです。Modbus
        で送るのは機能コード 01〜04
        だけで、検査のスクリプト（scripts/check_no_bacnet_writes.sh）が、変更のたびに
        readwrite_registers（機能コード 23）・mask_write_register（22）・call_method（Call）・SetRequest
        などの名前がコードにないかを調べます。
      </span>
    </p>
  );
}

defineDrill<SortVariant>({
  sim: "sort",
  variants: SORT_VARIANTS,
  nextPreviewUnit: "8-4",
  vars: sortVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => sortSheetTouch(),
  sheetStage: sortSheetStage,
  touchGate: (s) =>
    sortProgress(s.actions).done
      ? { ok: true, hint: "全部のやりとりを振り分けました" }
      : { ok: false, hint: "全部のやりとりを振り分けると次へ進めます" },
});
