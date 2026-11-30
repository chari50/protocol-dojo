import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Unit } from "../../../../content";
import { findUnit } from "../../../../content/load";
import { TermPicker } from "../../../glossary/TermPicker";
import { Icon, type IconName } from "../../../parts/Icon";
import { useEvents } from "../../../shell/log-context";
import { href } from "../../../shell/router";
import { registerUnitView, type UnitViewProps } from "../../registry";
import { fill, splitMarks } from "../wordorder-content";
import { type DrillContent, parseDrillContent } from "./content";
import { type DrillState, type DrillVariant, drillState } from "./state";
import "../wordorder.css";
import "./drill.css";

/**
 * Shared steps for drill units (1-5, 1-6, 1-7): 予想 → 触る → 確認 → 用語と完了.
 * A unit kind supplies its variants, the stage, the body of the 触る step and when
 * 「次へ」 is allowed there; 予想・確認・用語 are the same for every drill unit and follow
 * the 1-4 screens (the drawer reuses 1-4's wo-* styles).
 */
export interface DrillProps<V extends DrillVariant> extends UnitViewProps {
  s: DrillState<V>;
  content: DrillContent;
  /** Fill {placeholders} for the current version. */
  t: (text: string) => string;
}

export interface DrillSpec<V extends DrillVariant> {
  sim: string;
  variants: readonly V[];
  /** Values for {placeholders} in the unit's text; every number comes from src/engine. */
  vars: (v: V) => Record<string, string>;
  /** Unit previewed as tomorrow's question (read by the home). */
  nextPreviewUnit: string;
  Stage: ComponentType<DrillProps<V>>;
  /** The 触る drawer body, below the instruction. */
  Touch: ComponentType<DrillProps<V>>;
  /** Whether 「次へ」 is allowed on 触る, with the hint shown next to it. */
  touchGate: (s: DrillState<V>) => { ok: boolean; hint: string };
  /** Feedback for 「この情報では決められない」. */
  undecidable: string;
  /** Shown on 用語と完了 after the term is added, above 「できること」. */
  AfterTerm?: ComponentType<DrillProps<V>>;
}

export function defineDrill<V extends DrillVariant>(spec: DrillSpec<V>): void {
  const cache = new WeakMap<Unit, DrillContent>();
  const contentOf = (unit: Unit) => {
    let c = cache.get(unit);
    if (!c) {
      c = parseDrillContent(unit.sections);
      cache.set(unit, c);
    }
    return c;
  };

  function useDrill(props: UnitViewProps): DrillProps<V> {
    const events = useEvents();
    const s = drillState(events, props.unit.id, spec.variants, props.unit.term_id);
    const vars = spec.vars(s.variant);
    return { ...props, s, content: contentOf(props.unit), t: (text: string) => fill(text, vars) };
  }

  function Stage(props: UnitViewProps) {
    const p = useDrill(props);
    return (
      <div class="dr-stage" data-step={props.step}>
        <spec.Stage {...p} />
      </div>
    );
  }

  function Step(props: UnitViewProps) {
    const p = useDrill(props);
    if (props.step === 1) return <PredictStep {...p} />;
    if (props.step === 2) return <TouchStep {...p} />;
    if (props.step === 3) return <CheckStep {...p} undecidable={spec.undecidable} />;
    return <TermStep {...p} next={spec.nextPreviewUnit} After={spec.AfterTerm} />;
  }

  function TouchStep(p: DrillProps<V>) {
    const { s, content, t, setAdvance } = p;
    const gate = spec.touchGate(s);
    useAdvance(setAdvance, gate.ok, gate.hint);
    const opts = content.predict.options;
    let echo: string | null = null;
    if (s.prediction) {
      const o = opts[s.prediction.choice];
      const extra = o?.correct
        ? "ここで中身を確かめましょう。"
        : s.prediction.choice === opts.length - 1
          ? "ここで確かめましょう。"
          : "外れた分だけ、記憶に残りやすくなります。";
      echo = `あなたの予想：${t(o?.text ?? "")}（${s.prediction.sure ? "確信あり" : "たぶん"}）。${extra}`;
    }
    return (
      <div class="wo-step">
        {echo && (
          <p class="wo-echo">
            <Icon name="how_to_vote-fill" />
            <span>{echo}</span>
          </p>
        )}
        <p class="wo-q">{t(content.touch.instruction)}</p>
        <spec.Touch {...p} />
      </div>
    );
  }

  registerUnitView(spec.sim, {
    Stage,
    Step,
    question: (unit, events) => {
      const s = drillState(events, unit.id, spec.variants, unit.term_id);
      return fill(contentOf(unit).predict.question, spec.vars(s.variant));
    },
  });
}

/** Tell the frame whether 「次へ」 is allowed, whenever that changes. */
export function useAdvance(setAdvance: UnitViewProps["setAdvance"], ok: boolean, hint: string) {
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

function PredictStep<V extends DrillVariant>({ s, content, t, emit, setAdvance }: DrillProps<V>) {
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
      payload: { choice: String(picked), text: opt ? t(opt.text) : "", sure, correct: Boolean(opt?.correct) },
    });
  };
  const answer = t(p.answer);
  const cut = answer.indexOf("。");
  const head = cut < 0 ? answer : answer.slice(0, cut + 1);
  const rest = cut < 0 ? "" : answer.slice(cut + 1);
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
            <b>{head}</b>
            {rest && <p>{rest}</p>}
          </div>
        </>
      )}
      <Note />
    </div>
  );
}

function CheckStep<V extends DrillVariant>({
  unit,
  s,
  content,
  t,
  emit,
  setAdvance,
  undecidable,
}: DrillProps<V> & { undecidable: string }) {
  const c = content.check;
  const noun = unit.claim_noun;
  const [fb, setFb] = useState("");
  useAdvance(
    setAdvance,
    s.fixed,
    s.fixed ? "正しい指示を確認したら次へ" : `誤っていると思う${noun}をタップしてください`,
  );
  const whole: { id: string; icon: IconName; label: string; fb: string }[] = [
    {
      id: "missing",
      icon: "playlist_add",
      label: "足りないものがある",
      fb: `惜しいです。はっきり誤っている${noun}が、ほかに1つあります。`,
    },
    { id: "undecidable", icon: "help", label: "この情報では決められない", fb: undecidable },
  ];
  const hint = () =>
    emit({
      type: "hint_used",
      variant_id: s.variant.id,
      payload: { level: Math.min(3, s.wrongAnswers + 1) },
    });
  const tap = (i: number) => {
    if (s.fixed) return;
    const correct = Boolean(c.statements[i]?.correct);
    emit({
      type: "check_answer",
      variant_id: s.variant.id,
      payload: correct
        ? { answer: `statement-${i}`, correct, fixed: true }
        : { answer: `statement-${i}`, correct },
    });
    if (!correct) {
      hint();
      setFb(`その${noun}は合っています。ほかの${noun}も見てみましょう。`);
    } else setFb("");
  };
  const pressWhole = (w: (typeof whole)[number]) => {
    if (s.fixed) return;
    emit({ type: "check_answer", variant_id: s.variant.id, payload: { answer: w.id, correct: false } });
    hint();
    setFb(w.fb);
  };
  return (
    <div class="wo-step">
      <p class="wo-q">{t(c.question)}</p>
      <div class="wo-ai">
        <div class="wo-ai-head">
          <Icon name="smart_toy" />
          AIの回答<span class="who">{t(c.asked)}</span>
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
                    <span class="old">{t(st.text)}</span>
                    <span class="new">
                      <span class="lab">正しい指示</span>
                      {splitMarks(t(c.fix)).map((part, k) =>
                        k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>,
                      )}
                    </span>
                  </>
                ) : (
                  t(st.text)
                )}
              </span>
              <span class="mk" aria-hidden="true">
                <Icon name={isWrong ? "priority_high" : "check"} />
              </span>
              {isWrong && <span class="vh">（誤っている{noun}）</span>}
              {isOk && !isWrong && <span class="vh">（合っている{noun}）</span>}
            </button>
          );
        })}
      </div>
      {!s.fixed && (
        <div class="wo-whole">
          {whole.map((w) => (
            <button key={w.id} class="btn" type="button" onClick={() => pressWhole(w)}>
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

function TermStep<V extends DrillVariant>(
  p: DrillProps<V> & { next: string; After?: ComponentType<DrillProps<V>> },
) {
  const { unit, s, content, emit, setAdvance, next, After } = p;
  const y = content.term;
  useAdvance(setAdvance, s.termAdded, s.termAdded ? "" : "説明に合う語を選ぶと完了できます");
  const finish = (more: boolean) => {
    emit({ type: "unit_completed", payload: { next_preview_unit: next } });
    location.hash = more && findUnit(next) ? href.unit(next) : href.home();
  };
  return (
    <div class="wo-step">
      <p class="wo-q wo-name">{y.question}</p>
      <TermPicker
        termId={unit.term_id}
        unitId={unit.id}
        choices={y.choices}
        name={y.name}
        onAdded={() =>
          emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: next } })
        }
      />
      {s.termAdded && (
        <div class="wo-end">
          {After && <After {...p} />}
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

/** −／＋ knob shared by the drill stages (same look as the DDC-1 keys). */
export function Knob({
  label,
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
  children,
}: {
  label: string;
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  children: ComponentChildren;
}) {
  return (
    <fieldset class="ctl-io dr-knob" aria-label={label}>
      <button class="key" type="button" aria-label={prevLabel} onClick={onPrev}>
        <Icon name="remove" />
      </button>
      <div class="dr-knob-mid">{children}</div>
      <button class="key" type="button" aria-label={nextLabel} onClick={onNext}>
        <Icon name="add" />
      </button>
    </fieldset>
  );
}
