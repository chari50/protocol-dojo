import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  AI_FC,
  aiAsk,
  doneLine,
  fcText,
  MBTABLE_DONE,
  MBTABLE_VARIANTS,
  MBTABLE_WORDS,
  type MbPoint,
  type MbTableVariant,
  mbtableProgress,
  mbtableSheetTouch,
  mbtableVars,
  READ_FCS,
  replyText,
  requestText,
  TABLE_NAME,
} from "./mbtable-variants";
import "./intro.css";
import "./modbus.css";

/**
 * Unit 3-2 「Modbus の4つの表と機能コード」: four points of one device, one in each table.
 * For each, the learner picks the read function code; the device (separate tables) answers
 * with the value, another table's value, or exception 02. Each pick is a sim_action `read`;
 * every reply comes from src/engine/modbus-table.ts.
 */

type P = DrillProps<MbTableVariant>;

/** The device's register list: point, table, number. */
function PointList({ caption, points }: { caption: string; points: readonly MbPoint[] }) {
  return (
    <table class="rg-list">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">点</th>
          <th scope="col">表</th>
          <th scope="col">番号</th>
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.key}>
            <th scope="row">{p.name}</th>
            <td>{TABLE_NAME[p.table]}</td>
            <td>{p.number}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The register list of the 確認 (step 3): the first version's device, the three points it asks about. */
const CHECK_DEVICE = MBTABLE_VARIANTS[0] as MbTableVariant;
const CHECK_POINTS = CHECK_DEVICE.points.filter((p) => p.table !== "coil");

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad mb-scene">
        <PointList caption={`${CHECK_DEVICE.device} のレジスタ表`} points={CHECK_POINTS} />
      </div>
    );
  return (
    <div class="wo-scene dr-pad mb-scene">
      <PointList caption={`${v.device} のレジスタ表`} points={v.points} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = mbtableProgress(s.actions, v);
  const card = prog.current;
  const pick = (fc: number) => {
    const now = mbtableProgress(drillState(log.all(), unitId, MBTABLE_VARIANTS, "").actions, v).current;
    if (!now) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "read", card: now.key, fc } });
  };
  const last = prog.last;
  return (
    <div class="wo-scene dr-pad mb-scene">
      <ul class="pr-tiles mb-tiles" aria-label={`${v.device} の4つの点`}>
        {v.points.map((pt) => {
          const ok = prog.done.includes(pt.key);
          return (
            <li
              key={pt.key}
              class={`${ok ? "ok" : ""}${card?.key === pt.key ? " now" : ""}`}
              data-card={pt.key}
            >
              <b>{pt.name}</b>
              <span class="ro-who">
                {TABLE_NAME[pt.table]} {pt.number}番
              </span>
            </li>
          );
        })}
      </ul>
      {card ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="mt-card">
            <b>{card.name}</b>
            <span>
              {TABLE_NAME[card.table]} {card.number}番。
              {prog.aiRead ? "どの機能コードで読みますか？" : aiAsk(card)}
            </span>
          </p>
          {prog.aiRead ? (
            <fieldset class="pr-picks mb-fcs" aria-label={`${card.name}を読む機能コード`}>
              {READ_FCS.map((fc) => (
                <button key={fc} type="button" class="pr-pick mb-fc" onClick={() => pick(fc)}>
                  <span class="mb-fcno">{fcText(fc)}</span>
                </button>
              ))}
            </fieldset>
          ) : (
            <button type="button" class="pr-pick mb-fc mb-ai" onClick={() => pick(AI_FC)}>
              <span class="mb-fcno">{fcText(AI_FC)}</span> で読む（AIの設定）
            </button>
          )}
        </div>
      ) : (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>
            4つの点を、それぞれの表の機能コードで読みました。
            <small>{MBTABLE_DONE}</small>
          </span>
        </p>
      )}
      {last && (
        <div
          class={`mb-io${last.reply.kind === "exception" ? " is-exc" : last.right ? " is-ok" : " is-off"}`}
        >
          <p>
            <span class="lab">要求</span>
            <span data-testid="mt-req">{requestText(last.fc, last.point)}</span>
          </p>
        </div>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="mt-fb">
        {last ? replyText(v, last) : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = mbtableProgress(s.actions, v);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {MBTABLE_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>読めた点</span>
        <span data-testid="read-count">
          {prog.done.length} / {v.points.length}
        </span>
      </div>
      <ul class="nc-list" aria-label="読めた点">
        {v.points.map((pt) => {
          const on = prog.done.includes(pt.key);
          return (
            <li key={pt.key} class={on ? "ok" : ""} data-point={pt.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>
                  {pt.name}（{TABLE_NAME[pt.table]}）
                </b>
                <span class="tx">{on ? doneLine(pt) : "読めると、機能コードが出ます。"}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

defineDrill<MbTableVariant>({
  sim: "mbtable",
  variants: MBTABLE_VARIANTS,
  nextPreviewUnit: "3-3",
  vars: mbtableVars,
  Stage,
  Touch,
  sheetTouch: mbtableSheetTouch,
  touchGate: (s) =>
    mbtableProgress(s.actions, s.variant).finished
      ? { ok: true, hint: "4つの点を読みました" }
      : { ok: false, hint: "4つの点を読むと次へ進めます" },
});
