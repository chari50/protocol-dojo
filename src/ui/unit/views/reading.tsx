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
import { parseReadingContent, type ReadingContent } from "./reading-content";
import { type ReadingState, type ReadingVariant, readingState, stepKnob } from "./reading-state";
import { fill, splitMarks } from "./wordorder-content";
import "./wordorder.css";
import "./reading.css";

/**
 * Shared view for theme 2 (読み方): units 2-1 polling, 2-2 COV, 2-3 Trap.
 * Each sim supplies its versions, its one knob, an engine run per setting and the
 * timeline; the four steps (予想・触る・確認・用語と完了) are the same for all three.
 * The drawer reuses the 1-4 classes (wordorder.css) so the units look alike.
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
  };
  run: (v: V, knob: number) => R;
  /** Placeholder values for the unit text ({interval} etc.). */
  vars: (v: V) => Record<string, string>;
  panel: (
    v: V,
    knob: number,
    r: R,
  ) => {
    device: string;
    proto: string;
    line: [string, string];
    big: { label: string; value: string; unit: string };
    say: string;
  };
  Timeline: ComponentType<{ v: V; knob: number; r: R }>;
  /** Stage for steps 1, 3 and 4. */
  Scene: ComponentType<{ v: V; step: 1 | 3 | 4 }>;
  tried: { columns: [string, string, string]; row: (v: V, knob: number, r: R) => [TriedCell, TriedCell] };
  /** 「次へ」 on the touch step. */
  canLeave: (v: V, seen: readonly number[], run: (n: number) => R) => boolean;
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

const WHOLE = [
  {
    id: "missing",
    icon: "playlist_add",
    label: "足りないものがある",
    fb: "惜しいです。はっきり誤っている説明が、ほかに1つあります。",
  },
  {
    id: "undecidable",
    icon: "help",
    label: "この情報では決められない",
    fb: "実は、この情報で決められます。さっき触ったときの結果を思い出してください。",
  },
] as const;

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
    const panel = def.panel(v, s.knob, r);
    return (
      <div class="wo-scene rd-touch">
        <KnobPanel
          {...panel}
          options={def.knob.options.map((n) => def.knob.text(n).replace(/秒|℃/, ""))}
          current={def.knob.options.indexOf(s.knob)}
          knobLabel={def.knob.label}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        />
        <def.Timeline v={v} knob={s.knob} r={r} />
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
        <p class="wo-q">{t(p.question)}</p>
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

  function TouchStep({ unit, setAdvance }: UnitViewProps) {
    const { s, content, t } = useReading(unit);
    const v = s.variant;
    const opts = content.predict.options;
    const all = s.seen.length >= def.knob.options.length;
    const ok = def.canLeave(v, s.seen, (n) => def.run(v, n)) || all;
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
        <p class="wo-q">{t(content.touch.instruction)}</p>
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
              const cells = def.tried.row(v, n, def.run(v, n));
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
    const c = content.check;
    const [fb, setFb] = useState("");
    useAdvance(
      setAdvance,
      s.fixed,
      s.fixed ? "正しい指示を確認したら次へ" : `誤っていると思う${unit.claim_noun}をタップしてください`,
    );
    const wrongHint = () =>
      emit({
        type: "hint_used",
        variant_id: s.variant.id,
        payload: { level: Math.min(3, s.wrongAnswers + 1) },
      });
    const tap = (i: number) => {
      if (s.fixed) return;
      const correct = c.statements[i]?.correct === true;
      emit({
        type: "check_answer",
        variant_id: s.variant.id,
        payload: correct
          ? { answer: `statement-${i}`, correct, fixed: true }
          : { answer: `statement-${i}`, correct },
      });
      if (!correct) {
        wrongHint();
        setFb(`その${unit.claim_noun}は合っています。ほかの${unit.claim_noun}も見てみましょう。`);
      } else setFb("");
    };
    const whole = (w: (typeof WHOLE)[number]) => {
      if (s.fixed) return;
      emit({ type: "check_answer", variant_id: s.variant.id, payload: { answer: w.id, correct: false } });
      wrongHint();
      setFb(w.fb);
    };
    return (
      <div class="wo-step">
        <p class="wo-q">{c.question}</p>
        <div class="wo-ai">
          <div class="wo-ai-head">
            <Icon name="smart_toy" />
            AIの回答<span class="who">{c.asked}</span>
          </div>
          {c.statements.map((st, i) => {
            const isWrong = s.fixed && st.correct;
            const isOk = s.checkedOk.includes(i) || (s.fixed && !st.correct);
            return (
              <button
                key={st.text}
                type="button"
                class={`wo-stmt${isWrong ? " is-wrong" : ""}${isOk ? " is-ok" : ""}`}
                aria-disabled={s.fixed}
                onClick={() => tap(i)}
              >
                <span class="ln">{i + 1}</span>
                <span class="tx">
                  {isWrong ? (
                    <>
                      <span class="old">{st.text}</span>
                      <span class="new">
                        <span class="lab">正しい指示</span>
                        {splitMarks(c.fix).map((part, k) =>
                          k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>,
                        )}
                      </span>
                    </>
                  ) : (
                    st.text
                  )}
                </span>
                <span class="mk" aria-hidden="true">
                  <Icon name={isWrong ? "priority_high" : "check"} />
                </span>
                {isWrong && <span class="vh">（誤っている{unit.claim_noun}）</span>}
                {isOk && !isWrong && <span class="vh">（合っている{unit.claim_noun}）</span>}
              </button>
            );
          })}
        </div>
        {!s.fixed && (
          <div class="wo-whole">
            {WHOLE.map((w) => (
              <button key={w.id} class="btn" type="button" onClick={() => whole(w)}>
                <Icon name={w.icon} />
                {w.label}
              </button>
            ))}
          </div>
        )}
        <p class="wo-fb" aria-live="polite">
          {s.fixed ? "" : fb}
        </p>
        {s.fixed && (
          <div class="wo-fix">
            <p class="yes">
              <Icon name="check_circle-fill" />
              そこです。
            </p>
            <p>{t(c.explain)}</p>
          </div>
        )}
      </div>
    );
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
  });
}
