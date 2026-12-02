import type { ComponentChildren, ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Unit } from "../../../../content";
import { findUnit } from "../../../../content/load";
import type { LearnerEvent } from "../../../../core/log";
import { TermPicker } from "../../../glossary/TermPicker";
import { Icon } from "../../../parts/Icon";
import { useEvents } from "../../../shell/log-context";
import { href } from "../../../shell/router";
import { registerUnitView, type SheetStageStep, type UnitViewProps } from "../../registry";
import { TermPara } from "../../TermText";
import { fill } from "../wordorder-content";
import { CheckPanel } from "./check";
import { type DrillContent, parseDrillContent } from "./content";
import { ReviewSheet, reviewedIds, TermReview } from "./review";
import { type DrillState, type DrillVariant, drillState } from "./state";
import "../wordorder.css";
import "./drill.css";

/**
 * Shared steps for drill units (1-7, 1-8, 1-9): 予想 → 触る → 確認 → 用語と完了.
 * A unit kind supplies its variants, the stage, the body of the 触る step and when
 * 「次へ」 is allowed there; 予想・確認・用語 are the same for every drill unit and follow
 * the 4-4 screens (the drawer reuses 4-4's wo-* styles).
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
  /** Unit previewed as tomorrow's question (read by the home); "" for the last unit, which previews none. */
  nextPreviewUnit: string;
  Stage: ComponentType<DrillProps<V>>;
  /** The 触る drawer body, below the instruction. */
  Touch: ComponentType<DrillProps<V>>;
  /** Whether 「次へ」 is allowed on 触る, with the hint shown next to it. */
  touchGate: (s: DrillState<V>) => { ok: boolean; hint: string };
  /** Shown on 用語と完了 after the term is added, above 「できること」. */
  AfterTerm?: ComponentType<DrillProps<V>>;
  /** The 触る screen as text (what the learner reads there), for `npm run sheet`. */
  sheetTouch?: (v: V) => string;
  /** The 予想 / 確認 stage figure as text, for `npm run sheet` (L-107, L-053). */
  sheetStage?: (v: V, step: SheetStageStep) => string;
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
    if (props.step === 3) return <CheckStep {...p} />;
    return <TermStep {...p} next={spec.nextPreviewUnit} After={spec.AfterTerm} />;
  }

  function TouchStep(p: DrillProps<V>) {
    const { unit, s, content, t, emit, setAdvance } = p;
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
        <TermPara class="wo-q" text={t(content.touch.instruction)} unit={unit} step="touch" emit={emit} />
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
    vars: (unit, events) => spec.vars(drillState(events, unit.id, spec.variants, unit.term_id).variant),
    ...(spec.sheetTouch
      ? {
          sheetTouch: (unit: Unit, events: readonly LearnerEvent[]) =>
            spec.sheetTouch?.(drillState(events, unit.id, spec.variants, unit.term_id).variant) ?? "",
        }
      : {}),
    ...(spec.AfterTerm
      ? {
          sheetAfterTerm: (unit: Unit, events: readonly LearnerEvent[]) => {
            const After = spec.AfterTerm;
            if (!After) return null;
            const s = drillState(events, unit.id, spec.variants, unit.term_id);
            const vars = spec.vars(s.variant);
            const p: DrillProps<V> = {
              unit,
              step: 4,
              emit: () => {},
              setAdvance: () => {},
              s,
              content: contentOf(unit),
              t: (text: string) => fill(text, vars),
            };
            // A unit that adds no word (8-7) shows its review cards, all opened, above the card.
            const review = p.content.review;
            return review ? (
              <>
                <ReviewSheet items={review} />
                <After {...p} />
              </>
            ) : (
              <After {...p} />
            );
          },
        }
      : {}),
    ...(spec.sheetStage
      ? {
          sheetStage: (unit: Unit, events: readonly LearnerEvent[], step: SheetStageStep) =>
            spec.sheetStage?.(drillState(events, unit.id, spec.variants, unit.term_id).variant, step) ?? "",
        }
      : {}),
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

function PredictStep<V extends DrillVariant>({ unit, s, content, t, emit, setAdvance }: DrillProps<V>) {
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
            <b>{head}</b>
            {rest && <p>{rest}</p>}
          </div>
        </>
      )}
      <Note />
    </div>
  );
}

function CheckStep<V extends DrillVariant>({ unit, s, content, t, emit, setAdvance }: DrillProps<V>) {
  useAdvance(
    setAdvance,
    s.fixed,
    s.fixed ? "正しい指示を確認したら次へ" : `誤っていると思う${unit.claim_noun}をタップしてください`,
  );
  return <CheckPanel unit={unit} c={content.check} s={s} emit={emit} t={t} />;
}

function TermStep<V extends DrillVariant>(
  p: DrillProps<V> & { next: string; After?: ComponentType<DrillProps<V>> },
) {
  const { unit, s, content, emit, setAdvance, next, After } = p;
  const y = content.term;
  // A unit that adds no word (content.review, 8-7) is done once every card is opened. The cards
  // are read from this attempt's sim_actions, so they start closed again on a new attempt; that
  // is on purpose (recalling is the step) and nothing more is saved.
  const review = content.review;
  const opened = review ? reviewedIds(s.actions, review) : null;
  const done = review ? opened?.size === review.length : s.termAdded;
  useAdvance(
    setAdvance,
    done,
    done
      ? ""
      : review
        ? "語を思い出してから、カードをすべて開くと完了できます"
        : "説明に合う語を選ぶと完了できます",
  );
  const lastOpen = review && opened && opened.size === review.length - 1;
  const finish = (more: boolean) => {
    emit({ type: "unit_completed", payload: next ? { next_preview_unit: next } : {} });
    location.hash = more && findUnit(next) ? href.unit(next) : href.home();
  };
  return (
    <div class="wo-step">
      <p class="wo-q wo-name">{y.question}</p>
      {review && opened ? (
        <TermReview
          items={review}
          opened={opened}
          variantId={s.variant.id}
          emit={(e) => {
            emit(e);
            if (next && lastOpen && e.type === "sim_action" && !opened.has(String(e.payload?.unit)))
              emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: next } });
          }}
        />
      ) : (
        <TermPicker
          termId={unit.term_id}
          unitId={unit.id}
          choices={y.choices}
          name={y.name}
          onAdded={() =>
            next && emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: next } })
          }
        />
      )}
      {done && (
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
