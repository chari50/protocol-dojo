import type { ComponentChildren, ComponentType } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import type { Unit } from "../../../../content";
import { findUnit } from "../../../../content/load";
import type { LearnerEvent } from "../../../../core/log";
import { TermSummary } from "../../../glossary/TermSummary";
import { Icon } from "../../../parts/Icon";
import { useEvents } from "../../../shell/log-context";
import { href } from "../../../shell/router";
import { registerUnitView, type SheetStageStep, type UnitViewProps } from "../../registry";
import { TermPara } from "../../TermText";
import { fill } from "../wordorder-content";
import { CheckPanel } from "./check";
import { type DrillContent, parseDrillContent } from "./content";
import { IntroBody, setIntroPage, useIntroPage } from "./intro";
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
    return (
      <div class="wo-step">
        {!gate.ok && <PredictEcho s={s} content={content} t={t} />}
        <TermPara class="wo-q" text={t(content.touch.instruction)} unit={unit} step="touch" emit={emit} />
        <spec.Touch {...p} />
        {gate.ok && <AnswerCheck s={s} content={content} t={t} />}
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

/** The learner's prediction, shown at the top of 触る until the tasks are done. */
function PredictEcho<V extends DrillVariant>({ s, content, t }: Pick<DrillProps<V>, "s" | "content" | "t">) {
  if (!s.prediction) return null;
  const o = content.predict.options[s.prediction.choice];
  return (
    <p class="wo-echo">
      <Icon name="how_to_vote-fill" />
      <span>
        あなたの予想：{t(o?.text ?? "")}（{s.prediction.sure ? "確信あり" : "たぶん"}
        ）。触って確かめましょう。
      </span>
    </p>
  );
}

/**
 * Sentences of the 答え that only lead to the next screen (「次の画面で…」). The 答え is shown
 * after 触る now (予想 → 触る → 答え合わせ, 2026-12-02), so they are dropped there.
 */
export function answerForCheck(answer: string): string {
  return (answer.match(/[^。]+。?/g) ?? [answer])
    .filter((x) => !/次の画面/.test(x))
    .join("")
    .trim();
}

/** 「答え合わせ」: shown on 触る once its tasks are done — the prediction, hit or miss, and the 答え. */
export function AnswerCheck<V extends DrillVariant>({
  s,
  content,
  t,
}: Pick<DrillProps<V>, "s" | "content" | "t">) {
  const p = content.predict;
  const pick = s.prediction ? p.options[s.prediction.choice] : undefined;
  const right = p.options.find((o) => o.correct);
  const dunno = s.prediction !== null && s.prediction.choice === p.options.length - 1 && !pick?.correct;
  const verdict = !s.prediction
    ? ""
    : pick?.correct
      ? "予想どおりでした。"
      : dunno
        ? "触って確かめたことが答えです。"
        : "予想とちがいました。外れた分だけ、記憶に残りやすくなります。";
  const answer = answerForCheck(t(p.answer));
  return (
    <div class="wo-reveal dr-answer" aria-live="polite">
      <small>答え合わせ</small>
      <b>答え：{t(right?.text ?? "")}</b>
      {s.prediction && (
        <p class="dr-answer-mine">
          あなたの予想：{t(pick?.text ?? "")}。{verdict}
        </p>
      )}
      <p>{answer}</p>
    </div>
  );
}

function PredictStep<V extends DrillVariant>(p: DrillProps<V>) {
  const intro = p.unit.intro ?? [];
  const page = useIntroPage(p.unit.id, intro.length, p.s.prediction !== null);
  const { setPage, setAdvance, unit } = p;
  const shown = intro[page];
  useEffect(() => {
    if (!setPage) return;
    if (!shown) {
      // The 問い after 前提 pages: 「この5分で学ぶこと」 was on the first page already.
      setPage(intro.length ? { kicker: "予想", first: false } : null);
      return;
    }
    setPage({
      kicker: `前提 ${page + 1}/${intro.length}`,
      first: page === 0,
      onNext: () => setIntroPage(unit.id, page + 1),
    });
    setAdvance(true, page + 1 < intro.length ? "" : "次は予想です");
  }, [setPage, setAdvance, shown, page, intro.length, unit.id]);
  if (shown)
    return (
      <div class="wo-step">
        <IntroBody page={{ title: p.t(shown.title), body: p.t(shown.body) }} />
        {page > 0 && (
          <button type="button" class="btn dr-intro-back" onClick={() => setIntroPage(unit.id, page - 1)}>
            <Icon name="first_page" />
            前のページ
          </button>
        )}
      </div>
    );
  return <Predict {...p} />;
}

function Predict<V extends DrillVariant>({ unit, s, content, t, emit, setAdvance }: DrillProps<V>) {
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
          <p class="dr-next-touch" aria-live="polite">
            答えはまだ出しません。次の「触る」で自分で確かめてから、答え合わせをします。
          </p>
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
    done ? "" : review ? "用語を思い出してから、カードをすべて開くと完了できます" : "",
  );
  const lastOpen = review && opened && opened.size === review.length - 1;
  const previewed = s.termAdded;
  const onAdded = useCallback(() => {
    if (next && !previewed)
      emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: next } });
  }, [next, previewed, emit]);
  const finish = (more: boolean) => {
    emit({ type: "unit_completed", payload: next ? { next_preview_unit: next } : {} });
    location.hash = more && findUnit(next) ? href.unit(next) : href.home();
  };
  return (
    <div class="wo-step">
      {review && <p class="wo-q wo-name">{y.question}</p>}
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
        <TermSummary termId={unit.term_id} unitId={unit.id} onAdded={onAdded} />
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
