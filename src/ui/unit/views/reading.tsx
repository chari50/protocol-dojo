import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Unit } from "../../../content";
import { findUnit } from "../../../content/load";
import { TermPicker } from "../../glossary/TermPicker";
import { Icon } from "../../parts/Icon";
import { KnobPanel } from "../../parts/knob-panel";
import { useEvents, useLog } from "../../shell/log-context";
import { href } from "../../shell/router";
import { registerUnitView, type UnitViewProps } from "../registry";
import { TermPara } from "../TermText";
import { CheckPanel } from "./drill/check";
import { parseReadingContent, type ReadingContent } from "./reading-content";
import { type ReadingState, type ReadingVariant, readingState, stepKnob } from "./reading-state";
import { fill } from "./wordorder-content";
import "./wordorder.css";
import "./reading.css";

/**
 * Shared view for theme 2 (読み方): units 2-1 polling, 2-2 COV, 2-3 Trap.
 * Each sim supplies its versions, its one knob, an engine run per setting and the
 * timeline; the four steps (予想・触る・確認・用語と完了) are the same for all three.
 * The drawer reuses the 4-4 classes (wordorder.css) so the units look alike.
 */
export interface TriedCell {
  text: string;
  /** ok / ng add a check / cross icon (shape, not only colour). */
  tone?: "ok" | "ng";
}

export interface ReadingSim<V extends ReadingVariant, R> {
  sim: string;
  termId: string;
  variants: readonly V[];
  knob: {
    /** What the knob sets, e.g. "読む間隔". */
    label: string;
    options: readonly number[];
    start: (v: V) => number;
    /** Short text for the setting, e.g. "60秒", "なし". */
    text: (n: number) => string;
    /** Button names, when 「〜を下げる／上げる」 does not fit. */
    prevLabel?: string;
    nextLabel?: string;
  };
  run: (v: V, knob: number) => R;
  /**
   * Ask the learner to guess before the result of a setting is shown (2-2): the stage
   * hides the result (`revealed` false) until the guess is recorded as a sim_action
   * { action: "guess", knob, guess }.
   */
  guess?: {
    question: (v: V, knob: number, r: R) => string;
    options: readonly { id: string; label: string }[];
    /** The right option id and one sentence why, shown after the guess. */
    result: (v: V, knob: number, r: R) => { answer: string; text: string };
  };
  /** Placeholder values for the unit text ({interval} etc.). */
  vars: (v: V) => Record<string, string>;
  panel: (
    v: V,
    knob: number,
    r: R,
    revealed: boolean,
  ) => {
    device: string;
    proto: string;
    line: [string, string];
    big: { label: string; value: string; unit: string };
    say: string;
  };
  Timeline: ComponentType<{ v: V; knob: number; r: R; revealed: boolean }>;
  /** Stage for steps 1, 3 and 4. */
  Scene: ComponentType<{ v: V; step: 1 | 3 | 4 }>;
  tried: {
    columns: [string, string, string];
    row: (v: V, knob: number, r: R, guess: string | undefined) => [TriedCell, TriedCell];
  };
  /** 「次へ」 on the touch step. */
  canLeave: (
    v: V,
    seen: readonly number[],
    run: (n: number) => R,
    guesses: Readonly<Record<number, string>>,
  ) => boolean;
  touchHint: (ok: boolean, allSeen: boolean) => string;
  /** The field the cloud payload gains today. */
  json: (v: V, knob: number) => { point: string; value: string; field: string; fieldValue: string };
  /** The unit 「明日の問い」 points to, if it exists. */
  nextPreview?: string;
}

const contentCache = new WeakMap<Unit, ReadingContent>();
function contentOf(unit: Unit): ReadingContent {
  let c = contentCache.get(unit);
  if (!c) {
    c = parseReadingContent(unit.sections);
    contentCache.set(unit, c);
  }
  return c;
}

function useAdvance(setAdvance: UnitViewProps["setAdvance"], ok: boolean, hint: string) {
  useEffect(() => setAdvance(ok, hint), [setAdvance, ok, hint]);
}

function Note() {
  return (
    <p class="wo-note">
      <Icon name="info" />
      採点はしません。外れても大丈夫、そのほうが記憶に残ります
    </p>
  );
}

export function registerReadingView<V extends ReadingVariant, R>(def: ReadingSim<V, R>): void {
  const cfg = {
    variants: def.variants,
    options: def.knob.options,
    start: def.knob.start,
    termId: def.termId,
  };

  function useReading(unit: Unit) {
    const events = useEvents();
    const s = readingState(events, unit.id, cfg);
    const vars = def.vars(s.variant);
    return { s, content: contentOf(unit), t: (text: string) => fill(text, vars) };
  }

  /* ---------------------------------------------------------------- stage */

  function Stage({ unit, step, emit }: UnitViewProps) {
    const { s } = useReading(unit);
    return (
      <div class={`wo-stage rd-stage rd-${def.sim}`} data-step={step}>
        {step === 2 ? (
          <TouchStage unitId={unit.id} s={s} emit={emit} />
        ) : (
          <div class="wo-scene">
            <def.Scene v={s.variant} step={step} />
          </div>
        )}
      </div>
    );
  }

  function TouchStage({
    unitId,
    s,
    emit,
  }: {
    unitId: string;
    s: ReadingState<V>;
    emit: UnitViewProps["emit"];
  }) {
    const log = useLog();
    const v = s.variant;
    const r = def.run(v, s.knob);
    const go = (dir: 1 | -1) => {
      // Read the log again so quick repeated taps never act on a stale render.
      const now = readingState(log.all(), unitId, cfg).knob;
      const value = stepKnob(def.knob.options, now, dir);
      if (value === now) return;
      emit({ type: "sim_action", variant_id: v.id, payload: { action: "knob", value } });
    };
    const revealed = !def.guess || s.knob in s.guesses;
    const panel = def.panel(v, s.knob, r, revealed);
    return (
      <div class="wo-scene rd-touch">
        <KnobPanel
          {...panel}
          options={def.knob.options.map((n) => def.knob.text(n).replace(/秒|℃/, ""))}
          current={def.knob.options.indexOf(s.knob)}
          knobLabel={def.knob.label}
          prevLabel={def.knob.prevLabel}
          nextLabel={def.knob.nextLabel}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        />
        <def.Timeline v={v} knob={s.knob} r={r} revealed={revealed} />
      </div>
    );
  }

  /* ---------------------------------------------------------------- drawer */

  function PredictStep({ unit, emit, setAdvance }: UnitViewProps) {
    const { s, content, t } = useReading(unit);
    const p = content.predict;
    const [picked, setPicked] = useState<number | null>(null);
    useAdvance(
      setAdvance,
      s.prediction !== null,
      s.prediction ? "予想を記録しました" : "選んで決定すると次へ進めます",
    );
    const commit = (sure: boolean) => {
      if (picked === null || s.prediction) return;
      const opt = p.options[picked];
      emit({
        type: "prediction",
        variant_id: s.variant.id,
        payload: {
          choice: String(picked),
          text: opt ? t(opt.text) : "",
          sure,
          correct: opt?.correct === true,
        },
      });
    };
    const [ansHead, ...ansRest] = t(p.answer).split("。");
    return (
      <div class="wo-step">
        <TermPara class="wo-q" text={t(p.question)} unit={unit} step="predict" emit={emit} />
        {s.prediction === null ? (
          <>
            <fieldset class="wo-opts" aria-label="予想の選択肢">
              {p.options.map((o, i) => (
                <button
                  key={o.text}
                  class="wo-opt"
                  type="button"
                  aria-pressed={picked === i}
                  onClick={() => setPicked(i)}
                >
                  <span class="rb" />
                  <span>{t(o.text)}</span>
                </button>
              ))}
            </fieldset>
            <div class="wo-pair">
              <button class="btn solid" type="button" disabled={picked === null} onClick={() => commit(true)}>
                確信ありで決定
              </button>
              <button class="btn" type="button" disabled={picked === null} onClick={() => commit(false)}>
                たぶんで決定
              </button>
            </div>
          </>
        ) : (
          <>
            <div class="wo-mine">
              <Icon name="how_to_vote-fill" />
              <span>
                <small>あなたの予想</small>
                {s.prediction.sure ? "確信あり" : "たぶん"}・{t(p.options[s.prediction.choice]?.text ?? "")}
              </span>
            </div>
            <div class="wo-reveal" aria-live="polite">
              <b>{ansHead}。</b>
              <p>{ansRest.filter(Boolean).join("。")}。</p>
            </div>
          </>
        )}
        <Note />
      </div>
    );
  }

  function GuessBox({ s, emit }: { s: ReadingState<V>; emit: UnitViewProps["emit"] }) {
    const g = def.guess;
    if (!g) return null;
    const v = s.variant;
    const r = def.run(v, s.knob);
    const mine = s.guesses[s.knob];
    const res = g.result(v, s.knob, r);
    const label = (id: string) => g.options.find((o) => o.id === id)?.label ?? id;
    return (
      <div class="rd-guess" data-testid="guess">
        <p class="rd-guess-q">{g.question(v, s.knob, r)}</p>
        {mine === undefined ? (
          <div class="wo-pair">
            {g.options.map((o) => (
              <button
                key={o.id}
                class="btn"
                type="button"
                onClick={() =>
                  emit({
                    type: "sim_action",
                    variant_id: v.id,
                    payload: { action: "guess", knob: s.knob, guess: o.id },
                  })
                }
              >
                {o.label}
              </button>
            ))}
          </div>
        ) : (
          <p class={`rd-guess-a ${mine === res.answer ? "ok" : "ng"}`} aria-live="polite">
            <Icon name={mine === res.answer ? "check_circle-fill" : "cancel"} />
            <span>
              <small>
                あなたの予想：{label(mine)}（{mine === res.answer ? "予想どおり" : "予想と違う"}）
              </small>
              {res.text}
            </span>
          </p>
        )}
      </div>
    );
  }

  function TouchStep({ unit, emit, setAdvance }: UnitViewProps) {
    const { s, content, t } = useReading(unit);
    const v = s.variant;
    const opts = content.predict.options;
    const all = s.seen.length >= def.knob.options.length;
    const left = def.canLeave(v, s.seen, (n) => def.run(v, n), s.guesses);
    const ok = def.guess ? left : left || all;
    useAdvance(setAdvance, ok, def.touchHint(ok, all));
    let echo: string | null = null;
    const pred = s.prediction;
    if (pred) {
      const o = opts[pred.choice];
      const extra = o?.correct
        ? "そのとおりか、確かめましょう。"
        : pred.choice === opts.length - 1
          ? "ここで確かめましょう。"
          : "外れた分だけ、記憶に残りやすくなります。";
      echo = `あなたの予想：${t(o?.text ?? "")}（${pred.sure ? "確信あり" : "たぶん"}）。${extra}`;
    }
    const seenSorted = def.knob.options.filter((n) => s.seen.includes(n));
    return (
      <div class="wo-step">
        {echo && (
          <p class="wo-echo">
            <Icon name="how_to_vote-fill" />
            <span>{echo}</span>
          </p>
        )}
        <TermPara class="wo-q" text={t(content.touch.instruction)} unit={unit} step="touch" emit={emit} />
        <GuessBox s={s} emit={emit} />
        <div class="wo-tried-h">
          <span>試した{def.knob.label}</span>
          <span>
            {s.seen.length} / {def.knob.options.length}
          </span>
        </div>
        <table class="rd-tried" aria-label={`試した${def.knob.label}と結果`}>
          <thead>
            <tr>
              {def.tried.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {seenSorted.map((n) => {
              const cells = def.tried.row(v, n, def.run(v, n), s.guesses[n]);
              return (
                <tr key={n} class={n === s.knob ? "now" : ""} data-knob={n}>
                  <th scope="row">{def.knob.text(n)}</th>
                  {cells.map((c) => (
                    <td key={c.text} class={c.tone ?? ""}>
                      {c.tone && <Icon name={c.tone === "ok" ? "check_circle-fill" : "cancel"} />}
                      {c.text}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  function CheckStep({ unit, emit, setAdvance }: UnitViewProps) {
    const { s, content, t } = useReading(unit);
    useAdvance(
      setAdvance,
      s.fixed,
      s.fixed ? "正しい指示を確認したら次へ" : `誤っていると思う${unit.claim_noun}をタップしてください`,
    );
    return <CheckPanel unit={unit} c={content.check} s={s} emit={emit} t={t} />;
  }

  function TermStep({ unit, emit, setAdvance }: UnitViewProps) {
    const { s, content } = useReading(unit);
    const y = content.term;
    useAdvance(setAdvance, s.termAdded, s.termAdded ? "" : "説明に合う語を選ぶと完了できます");
    const next = def.nextPreview && findUnit(def.nextPreview) ? def.nextPreview : undefined;
    const onAdded = () => {
      if (next) emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: next } });
    };
    const finish = (more: boolean) => {
      emit({ type: "unit_completed", payload: next ? { next_preview_unit: next } : {} });
      location.hash = more && next ? href.unit(next) : href.home();
    };
    const j = def.json(s.variant, s.knob);
    return (
      <div class="wo-step">
        <figure class="wo-json">
          <figcaption class="cap">クラウドへ送るデータ</figcaption>
          {"{\n  "}
          <span class="k">"point_id"</span>
          {`: "${j.point}",\n  `}
          <span class="k">"value"</span>
          {`: ${j.value},\n  `}
          <span class="nw">
            <span class="k">"{j.field}"</span>: {j.fieldValue}
          </span>
          <span class="nwtag">← 今日ふえた</span>
          {"\n}"}
        </figure>
        <p class="wo-q wo-name">{y.question}</p>
        <TermPicker
          termId={def.termId}
          choices={y.choices}
          name={y.name}
          unitId={unit.id}
          onAdded={onAdded}
        />
        {s.termAdded && (
          <div class="wo-end">
            <p class="wo-can">{y.canDo}</p>
            <div class="wo-tomorrow">
              <Icon name="wb_twilight" />
              <div>
                <small>明日の問い</small>
                <b>{y.tomorrow}</b>
              </div>
            </div>
            <div class="wo-pair wo-endpair">
              <button class="btn" type="button" onClick={() => finish(false)}>
                今日はここまで
              </button>
              <button class="btn" type="button" onClick={() => finish(true)}>
                もう1つ
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  function Step(props: UnitViewProps) {
    if (props.step === 1) return <PredictStep {...props} />;
    if (props.step === 2) return <TouchStep {...props} />;
    if (props.step === 3) return <CheckStep {...props} />;
    return <TermStep {...props} />;
  }

  registerUnitView(def.sim, {
    Stage,
    Step,
    question: (unit, events) =>
      fill(contentOf(unit).predict.question, def.vars(readingState(events, unit.id, cfg).variant)),
    vars: (unit, events) => def.vars(readingState(events, unit.id, cfg).variant),
  });
}
