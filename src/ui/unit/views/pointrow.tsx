import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CELLS,
  type Cell,
  CHECK_ROW,
  cellOf,
  cellText,
  csvCells,
  HEADINGS,
  jsonLines,
  LIST_CAPTION,
  LIST_ROWS,
  type ListRow,
  litFor,
  POINTROW_DONE,
  POINTROW_VARIANTS,
  POINTROW_WORDS,
  type PointRowVariant,
  pointrowProgress,
  pointrowSheetStage,
  pointrowSheetTouch,
  pointrowVars,
  ROLE_LABEL,
  ROLES,
  type Role,
  rowOf,
  sortFeedback,
} from "./pointrow-variants";
import "./intro.css";
import "./val.css";
import "./pointrow.css";

/**
 * Unit 3-1 「設計図書の一覧の1行を読む」: eight cells of a two-row point list, one card at a
 * time. The learner says what each cell tells the gateway (sim_action `sort`); the stage
 * shows the row as facility-point-gateway's points.csv and the json_v1 item it sends, and
 * lights the column and the key of every cell sorted (src/engine/pointrow.ts).
 */

type P = DrillProps<PointRowVariant>;

/** The point list: the cell `now` is outlined, the cells in `done` are marked. */
function PointList({
  rows,
  now,
  done = [],
  testId,
}: {
  rows: readonly ListRow[];
  now?: Cell | null;
  done?: readonly string[];
  testId: string;
}) {
  const state = (r: ListRow, h: string) => {
    const c = CELLS.find((x) => x.row === r.key && x.heading === h);
    if (!c) return "";
    if (now?.key === c.key) return "now";
    return done.includes(c.key) ? "ok" : "";
  };
  return (
    <table class="rg-list pl-list" data-testid={testId}>
      <caption>{LIST_CAPTION}</caption>
      <thead>
        <tr>
          {HEADINGS.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            {HEADINGS.map((h, i) => {
              const st = state(r, h);
              const Tag = i === 0 ? "th" : "td";
              return (
                <Tag key={h} {...(i === 0 ? { scope: "row" } : {})} class={st}>
                  {r.cells[h]}
                  {st === "now" && <span class="vh">（いまのカード）</span>}
                </Tag>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The row as points.csv and as the json_v1 item, with the sorted cells lit. */
function RowFiles({ row, sorted }: { row: ListRow; sorted: readonly string[] }) {
  const lit = litFor(row, sorted);
  return (
    <>
      <figure class="ts-times pl-csv" data-testid="pl-csv">
        <figcaption class="cap">points.csv の {row.cells.点名称} の行（空でない列）</figcaption>
        <dl>
          {csvCells(row).map(([k, t]) => (
            <div key={k} class={lit.columns.has(k) ? "hot" : ""}>
              <dt>{k}</dt>
              <dd>{t}</dd>
            </div>
          ))}
        </dl>
      </figure>
      <figure class="wo-json dr-json pl-json" data-testid="pl-json">
        <figcaption class="cap">クラウドへ送る1件（json_v1）</figcaption>
        {jsonLines(row).map((l, i) => (
          <span key={`${i}-${l.text}`} class={`ln${l.path && lit.keys.has(l.path) ? " hot" : ""}`}>
            {l.text}
            {"\n"}
          </span>
        ))}
      </figure>
    </>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad pl-scene">
        <PointList rows={[CHECK_ROW]} testId="pl-check" />
      </div>
    );
  return (
    <div class="wo-scene dr-pad pl-scene">
      <PointList rows={LIST_ROWS} now={step === 1 ? cellOf(s.variant.cell) : null} testId="pl-predict" />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = pointrowProgress(s.actions);
  const pick = (role: Role) => {
    const c = pointrowProgress(drillState(log.all(), unitId, POINTROW_VARIANTS, "").actions).current;
    if (!c) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "sort", cell: c.key, pick: role } });
  };
  const c = prog.current;
  const row = rowOf(c?.row ?? prog.last?.cell.row ?? "ra");
  return (
    <div class="wo-scene dr-pad pl-scene">
      <PointList rows={LIST_ROWS} now={c} done={prog.sorted} testId="pl-list" />
      {c ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="pl-card">
            <b>
              {c.heading}「{cellText(c)}」
            </b>
            <span>{rowOf(c.row).cells.点名称} の行。この欄は、ゲートウェイに何を伝える？</span>
          </p>
          <fieldset class="pr-picks pl-picks" aria-label={`${c.heading}「${cellText(c)}」が伝えること`}>
            {ROLES.map((r) => (
              <button key={r} type="button" class="pr-pick" onClick={() => pick(r)}>
                {ROLE_LABEL[r]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <p class="pr-done" data-testid="pl-done">
          <Icon name="check_circle-fill" />
          <span>{POINTROW_DONE}</span>
        </p>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="pl-fb">
        {prog.last ? sortFeedback(prog.last) : ""}
      </p>
      <RowFiles row={row} sorted={prog.sorted} />
    </div>
  );
}

function Touch({ s }: P) {
  const prog = pointrowProgress(s.actions);
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {POINTROW_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {prog.sorted.length} / {CELLS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {CELLS.map((c) => {
          const on = prog.sorted.includes(c.key);
          return (
            <li
              key={c.key}
              class={`${on ? "ok" : ""}${prog.current?.key === c.key ? " now" : ""}`}
              data-task={c.key}
            >
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>
                  {rowOf(c.row).cells.点名称}・{c.heading}
                </b>
                <span class="tx">
                  {on ? `${ROLE_LABEL[c.role]}を伝えます（${c.column}）。` : "上のカードで選びましょう。"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<PointRowVariant>({
  sim: "pointrow",
  variants: POINTROW_VARIANTS,
  nextPreviewUnit: "3-2",
  vars: pointrowVars,
  Stage,
  Touch,
  sheetTouch: pointrowSheetTouch,
  sheetStage: pointrowSheetStage,
  touchGate: (s) =>
    pointrowProgress(s.actions).done
      ? { ok: true, hint: `${CELLS.length}つの欄を振り分けました` }
      : { ok: false, hint: `${CELLS.length}つの欄を振り分けると次へ進めます` },
});
