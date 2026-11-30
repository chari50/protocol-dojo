import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { canRecordReview, mastery, type ReviewItem } from "../../core/progress/review";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { MasteryMark } from "./MasteryMark";
import type { ReviewQuestion } from "./questions";
import "./review.css";

interface Props {
  item: ReviewItem;
  /** The unit the question comes from, and the question. */
  unit: Unit;
  question: ReviewQuestion;
  /** The unit whose schedule the answer moves (for the mark). */
  scheduled: Unit | undefined;
  /**
   * extra: おまけ / quick: 30秒 / reflection: ふりかえり日 — a review_answer that moves the schedule.
   * warmup: おかえり's warm-up — a warmup_answer that counts for nothing (no schedule, no ◐●).
   */
  mode: "extra" | "quick" | "reflection" | "warmup";
  /** Called once the answer is recorded. */
  onAnswered?: (correct: boolean) => void;
  /** Shown under the result (the caller's 「もう1問」「次へ」 etc.). */
  after?: ComponentChildren;
}

/** One review question: pick, decide 確信あり／たぶん, then see why. No time limit. */
export function ReviewCard({ item, unit, question: q, scheduled, mode, onAnswered, after }: Props) {
  const log = useLog();
  const events = useEvents();
  const [picked, setPicked] = useState<number | null>(null);
  const [hinted, setHinted] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; sure: boolean } | null>(null);
  const [stale, setStale] = useState(false);
  const right = q.choices.find((c) => c.correct);

  const commit = (sure: boolean) => {
    if (picked === null || result) return;
    const correct = Boolean(q.choices[picked]?.correct);
    const counted = mode !== "warmup";
    // Another tab may have answered since this card was shown: recheck the live log.
    if (counted && !canRecordReview(log.all(), item.unit_id, new Date())) {
      setStale(true);
      return;
    }
    log.append({
      type: counted ? "review_answer" : "warmup_answer",
      unit_id: item.unit_id,
      item_id: item.q,
      variant_id: item.variant_id,
      content_ver: unit.content_ver,
      payload: {
        correct,
        sure,
        hinted,
        item_unit: item.item_unit,
        axis: item.axis,
        protocol: item.protocol,
        mode,
        due: item.due,
      },
    });
    setResult({ correct, sure });
    onAnswered?.(correct);
  };

  const h = `rv-q-${item.q}`;
  return (
    <article class="rv-card" aria-labelledby={h} data-review-q={item.q}>
      <p class="rv-meta">
        <span class="rv-unit">
          {unit.id} {unit.title}
        </span>
        {scheduled ? <MasteryMark m={mastery(events, scheduled)} /> : null}
      </p>
      {q.facts?.length ? (
        <ul class="rv-facts mono">
          {q.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
      <h2 class="rv-prompt" id={h}>
        {q.prompt}
      </h2>
      {q.asked ? (
        <p class="rv-asked">
          <Icon name="smart_toy" />
          <span>
            AIへの質問：<b>{q.asked}</b>
          </span>
        </p>
      ) : null}
      <fieldset class="rv-choices">
        <legend class="vh">選択肢</legend>
        {q.choices.map((c, i) => {
          const state = result ? (c.correct ? " is-right" : picked === i ? " is-miss" : "") : "";
          return (
            <button
              key={c.text}
              type="button"
              class={`rv-choice${state}`}
              aria-pressed={picked === i}
              aria-disabled={result !== null}
              onClick={() => !result && setPicked(i)}
            >
              <span class="rb" aria-hidden="true" />
              <span class="tx">{c.text}</span>
              {result && c.correct ? <span class="vh">（正解）</span> : null}
            </button>
          );
        })}
      </fieldset>

      {!result && q.hint ? (
        hinted ? (
          <p class="rv-hint" aria-live="polite">
            <Icon name="lightbulb" />
            {q.hint}
          </p>
        ) : (
          <button class="rv-hint-btn" type="button" onClick={() => setHinted(true)}>
            <Icon name="lightbulb" />
            どのあたり？
          </button>
        )
      ) : null}

      {stale ? (
        <div class="rv-result" aria-live="polite">
          <p>この問いは、別の画面ですでに答えています。今日の復習はここまでです。</p>
          {after}
        </div>
      ) : !result ? (
        <div class="rv-pair">
          <button class="btn solid" type="button" disabled={picked === null} onClick={() => commit(true)}>
            確信ありで決定
          </button>
          <button class="btn" type="button" disabled={picked === null} onClick={() => commit(false)}>
            たぶんで決定
          </button>
        </div>
      ) : (
        <div class={`rv-result${result.correct ? " is-right" : " is-miss"}`} aria-live="polite">
          <p class="rv-verdict">
            <Icon name={result.correct ? "check_circle-fill" : "priority_high"} />
            {result.correct
              ? "正解です。"
              : q.asked
                ? `誤っている${unit.claim_noun}は「${right?.text ?? ""}」でした。`
                : `正解は「${right?.text ?? ""}」でした。`}
          </p>
          {mode === "warmup" ? null : !result.correct && result.sure ? (
            <p class="rv-sure">自信があった問いほど、直りやすいです。明日もう一度出します。</p>
          ) : !result.correct ? (
            <p class="rv-sure">明日もう一度出します。</p>
          ) : null}
          <p>{q.explain}</p>
          {q.fix ? (
            <p class="rv-fix">
              <span class="lab">正しい指示</span>
              {q.fix
                .split("==")
                .map((part, k) => (k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>))}
            </p>
          ) : null}
          {after}
        </div>
      )}
    </article>
  );
}
