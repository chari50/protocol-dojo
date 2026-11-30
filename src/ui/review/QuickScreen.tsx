import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { findUnit, units } from "../../content/load";
import { findTerm, type GlossaryEntry, learnedEntries } from "../../core/glossary";
import type { LearnerEvent } from "../../core/log";
import { nextStep, stepUnit } from "../../core/progress/next-step";
import { quickReview, type ReviewItem } from "../../core/progress/review";
import { Icon } from "../parts/Icon";
import { useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { reviewQuestion } from "./questions";
import { ReviewCard } from "./ReviewCard";
import "./review.css";

/** The term of 30秒 mode: a learned one (taking turns), else the one the next unit adds. */
export function quickTerm(
  events: readonly LearnerEvent[],
  all: readonly Unit[],
  now: Date,
): { entry: GlossaryEntry; learned: boolean } | null {
  const learned = learnedEntries(events, findTerm);
  if (learned.length) {
    const turns = events.filter((e) => e.type === "quick_done").length;
    const entry = learned[turns % learned.length];
    if (entry) return { entry, learned: true };
  }
  const next = stepUnit(nextStep(events, all, now));
  const entry = next ? findTerm(next.term_id) : undefined;
  return entry ? { entry, learned: false } : null;
}

type Phase = "review" | "term" | "done";

/** 30秒だけ: one review question and one term, then 「今日も触りました」. */
export function QuickScreen() {
  const log = useLog();
  // Fixed when the screen opens, so answering does not swap the question.
  const [item] = useState<ReviewItem | null>(() => {
    const i = quickReview(log.all(), units, new Date());
    return i && reviewQuestion(i, findUnit) ? i : null;
  });
  const [term] = useState(() => quickTerm(log.all(), units, new Date()));
  const [phase, setPhase] = useState<Phase>(item ? "review" : "term");
  const [answered, setAnswered] = useState(false);
  const [open, setOpen] = useState(false);
  const shown = item ? reviewQuestion(item, findUnit) : null;

  const finish = () => {
    log.append({
      type: "quick_done",
      payload: { review: answered, ...(term ? { term_id: term.entry.id } : {}) },
    });
    setPhase("done");
  };

  return (
    <section class="sheet rv" aria-labelledby="rv-h" style={{ marginTop: 0 }} data-phase={phase}>
      <p class="eyebrow rv-eyebrow">
        <Icon name="timer" />
        30秒だけ
      </p>

      {phase === "review" && item && shown ? (
        <>
          <h1 id="rv-h" class="rv-h">
            復習を1問
          </h1>
          <ReviewCard
            item={item}
            unit={shown.unit}
            question={shown.question}
            scheduled={findUnit(item.unit_id)}
            mode="quick"
            onAnswered={() => setAnswered(true)}
            after={
              <div class="rv-pair one">
                <button class="btn solid" type="button" onClick={() => setPhase("term")}>
                  用語を1つ
                  <Icon name="arrow_forward" />
                </button>
              </div>
            }
          />
          {!answered ? (
            <div class="rv-skip">
              <button class="btn" type="button" onClick={() => setPhase("term")}>
                <Icon name="skip_next" />
                とばして用語へ
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {phase === "term" ? (
        <>
          <h1 id="rv-h" class="rv-h">
            この用語を説明できますか？
          </h1>
          {term ? (
            <div class="rv-flash" data-term-id={term.entry.id}>
              {!term.learned ? <p class="rv-flash-note">次の単元で出会う用語です。</p> : null}
              <p class="rv-word">
                <b>{term.entry.word.ja}</b>
                <span lang="en">{term.entry.word.en}</span>
              </p>
              {open ? (
                <p class="rv-def" aria-live="polite">
                  {term.entry.definition}
                </p>
              ) : (
                <p class="rv-def-hidden">頭の中で説明してから、答えを見ましょう。</p>
              )}
            </div>
          ) : (
            <p class="rv-lead">用語はまだありません。</p>
          )}
          <div class={`rv-pair${term && !open ? "" : " one"}`}>
            {term && !open ? (
              <button class="btn" type="button" onClick={() => setOpen(true)}>
                <Icon name="visibility" />
                答えを見る
              </button>
            ) : null}
            <button class="btn solid" type="button" onClick={finish}>
              終わる
            </button>
          </div>
        </>
      ) : null}

      {phase === "done" ? (
        <div class="rv-done">
          <Icon name="check_circle-fill" />
          <h1 id="rv-h" class="rv-h">
            今日も触りました。
          </h1>
          <p class="rv-lead">短い時間でも、思い出すたびに記憶は強くなります。</p>
          <a class="btn solid" href={href.home()}>
            ホームへ戻る
          </a>
        </div>
      ) : null}
    </section>
  );
}
