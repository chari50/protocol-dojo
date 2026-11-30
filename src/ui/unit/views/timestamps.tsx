import { Icon } from "../../parts/Icon";
import { RoutePath } from "../../parts/route-path";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill, Knob } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  BRINGS_LABEL,
  type Brings,
  bringsFeedback,
  CHECK_SCENE,
  checkTimes,
  TIMES_DONE,
  TIMES_VARIANTS,
  TIMES_WORDS,
  type TimeRow,
  type TimesVariant,
  TS_CARDS,
  timeRows,
  timesProgress,
  timesSheetTouch,
  timesVars,
  WAITS,
  waitTaskText,
} from "./timestamps-variants";
import "./intro.css";
import "./val.css";

/**
 * Unit 5-2 「3つの時刻」: change how long a value waited in the outbox and watch the three
 * times (sim_action `wait`), then say for three ways of reading whether the device's time
 * comes with the value (sim_action `brings`).
 */

type P = DrillProps<TimesVariant>;

function Times({ rows, caption }: { rows: readonly TimeRow[]; caption: string }) {
  return (
    <figure class="ts-times" data-testid="times">
      <figcaption class="cap">{caption}</figcaption>
      <dl>
        {rows.map((r) => (
          <div key={r.key} data-ts={r.key}>
            <dt>{r.key}</dt>
            <dd>
              <b class="ts-clock">{r.clock}</b>
              <span class="ts-who">{r.who}</span>
              <span class="ts-gap">{r.fromRead}</span>
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  const v = s.variant;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad">
        <RoutePath
          open={["A", "B"]}
          focus="C"
          caption={`区間C（ゲートウェイ→クラウド）が ${v.delay}分切れていた`}
        />
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3) {
    const t = checkTimes();
    return (
      <div class="wo-scene dr-pad">
        <ul class="ts-check" aria-label="確認の場面">
          <li>
            <span>ゲートウェイが読んだ</span>
            <b>{t.read}</b>
          </li>
          <li>
            <span>outbox で待った</span>
            <b>{CHECK_SCENE.wait / 60}時間</b>
          </li>
          <li>
            <span>クラウドが受けた</span>
            <b>{t.received}</b>
          </li>
        </ul>
      </div>
    );
  }
  return (
    <div class="wo-scene dr-pad">
      <Times rows={timeRows(v, v.delay)} caption={`outbox で ${v.delay}分待った値の3つの時刻`} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const prog = timesProgress(s.actions, v);
  const now = () => timesProgress(drillState(log.all(), unitId, TIMES_VARIANTS, "").actions, v);
  const move = (dir: 1 | -1) => {
    const i = (WAITS as readonly number[]).indexOf(now().wait) + dir;
    const w = WAITS[i];
    if (w === undefined) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "wait", wait: w } });
  };
  const pick = (b: Brings) => {
    const c = now().current;
    if (!c) return;
    emit({ type: "sim_action", variant_id: v.id, payload: { action: "brings", card: c.key, pick: b } });
  };
  const card = prog.current;
  return (
    <div class="wo-scene dr-pad">
      <div class="controller">
        <div class="ctl-head">
          <span>GW-1</span>
          <span class="proto">outbox</span>
        </div>
        <Times rows={timeRows(v, prog.wait)} caption={`冷凍機 R-1 の${v.point}（OPC UA で読んだ値）`} />
        <Knob
          label="outbox で待った時間"
          prevLabel="待った時間を減らす"
          nextLabel="待った時間を増やす"
          onPrev={() => move(-1)}
          onNext={() => move(1)}
        >
          <span class="dr-count">
            outbox で待った <b data-testid="wait">{prog.wait}分</b>
          </span>
        </Knob>
      </div>
      {card ? (
        <div class="pr-ask">
          <p class="pr-card" data-testid="ts-card">
            <b>{card.proto}</b>
            <span>機器が付けた時刻は、値と一緒に来る？</span>
          </p>
          <fieldset class="pr-picks ts-picks" aria-label={`${card.proto}で来る時刻`}>
            {(Object.keys(BRINGS_LABEL) as Brings[]).map((b) => (
              <button key={b} type="button" class="pr-pick" onClick={() => pick(b)}>
                {BRINGS_LABEL[b]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : prog.done ? (
        <p class="pr-done">
          <Icon name="check_circle-fill" />
          <span>{TIMES_DONE}</span>
        </p>
      ) : null}
      <p class="pr-fb" aria-live="polite" data-testid="ts-fb">
        {prog.last ? bringsFeedback(prog.last) : ""}
      </p>
      <span class="vh" aria-live="polite">{`outbox で待った時間は ${prog.wait}分です。`}</span>
    </div>
  );
}

function Touch({ s }: P) {
  const v = s.variant;
  const prog = timesProgress(s.actions, v);
  const w = waitTaskText(v);
  const total = 1 + TS_CARDS.length;
  const count = (prog.waited ? 1 : 0) + prog.sorted.length;
  return (
    <>
      <dl class="p1-points qv-words" aria-label="ことば">
        {TIMES_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {count} / {total}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        <li class={`${prog.waited ? "ok" : " now"}`} data-task="wait">
          <span class="mk">
            <Icon name={prog.waited ? "check_circle-fill" : "help"} />
          </span>
          <span>
            <b>{w.title}</b>
            <span class="tx">{prog.waited ? w.done : "上の −／＋ で ためしましょう。"}</span>
          </span>
        </li>
        {TS_CARDS.map((c) => {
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
                <b>{c.proto}: 機器が付けた時刻は？</b>
                <span class="tx">{on ? BRINGS_LABEL[c.brings] : "上のカードで選びましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

defineDrill<TimesVariant>({
  sim: "timestamps",
  variants: TIMES_VARIANTS,
  nextPreviewUnit: "5-3",
  vars: timesVars,
  Stage,
  Touch,
  sheetTouch: timesSheetTouch,
  touchGate: (s) =>
    timesProgress(s.actions, s.variant).done
      ? { ok: true, hint: "3つの時刻を確かめました" }
      : { ok: false, hint: "待った時間を変え、3枚のカードに答えると次へ進めます" },
});
