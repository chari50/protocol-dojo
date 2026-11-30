import { useEffect, useState } from "preact/hooks";
import type { Unit } from "../../content";
import type { LearnerEvent } from "../../core/log";
import { dueReviews, extraPending, type ReviewItem } from "../../core/progress/review";
import { Icon } from "../parts/Icon";
import { useLog } from "../shell/log-context";
import { reviewQuestion } from "./questions";
import { ReviewCard } from "./ReviewCard";
import "./review.css";

/** The due review items that can be shown (their question renders), at most 2 a day. */
export function showableDue(
  events: readonly LearnerEvent[],
  units: readonly Unit[],
  now: Date,
  find: (id: string) => Unit | undefined,
): ReviewItem[] {
  return dueReviews(events, units, now).filter((i) => reviewQuestion(i, find) !== null);
}

/** True when the home should first offer おまけ (a unit was just finished and a review is due). */
export function shouldOfferExtra(
  events: readonly LearnerEvent[],
  units: readonly Unit[],
  now: Date,
  find: (id: string) => Unit | undefined,
): boolean {
  return extraPending(events, units, now) && showableDue(events, units, now, find).length > 0;
}

interface Props {
  units: readonly Unit[];
  find: (id: string) => Unit | undefined;
  /** Back to the home. */
  onDone: () => void;
}

/**
 * おまけ1問（20秒）: after a unit, up to 2 due review questions, each skippable.
 * It never says how many are due or how late they are.
 */
export function ExtraReview({ units, find, onDone }: Props) {
  const log = useLog();
  const first = () => showableDue(log.all(), units, new Date(), find)[0] ?? null;
  const [item, setItem] = useState<ReviewItem | null>(first);
  const [answered, setAnswered] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const shown = item ? reviewQuestion(item, find) : null;
  const missing = shown === null;
  useEffect(() => {
    if (missing) onDone();
  }, [missing, onDone]);
  if (!item || !shown) return null;

  const skip = () => {
    log.append({ type: "review_skipped", payload: { unit_id: item.unit_id } });
    onDone();
  };
  const more = () => {
    setItem(first());
    setAnswered(false);
  };

  return (
    <section class="sheet rv" aria-labelledby="rv-h" style={{ marginTop: 0 }}>
      <p class="eyebrow rv-eyebrow">
        <Icon name="timer" />
        おまけ1問（20秒）
      </p>
      <h1 id="rv-h" class="rv-h">
        単元おつかれさまでした。思い出す練習を1問どうぞ。
      </h1>
      <p class="rv-lead">答えなくても大丈夫です。採点はしません。</p>
      <ReviewCard
        key={`${item.unit_id}:${item.q}:${item.attempt}`}
        item={item}
        unit={shown.unit}
        question={shown.question}
        scheduled={find(item.unit_id)}
        mode="extra"
        onAnswered={() => {
          setAnswered(true);
          setHasMore(first() !== null);
        }}
        after={
          <div class={`rv-pair${hasMore ? "" : " one"}`}>
            <button class="btn" type="button" onClick={onDone}>
              ホームへ
            </button>
            {hasMore ? (
              <button class="btn solid" type="button" onClick={more}>
                もう1問
                <Icon name="arrow_forward" />
              </button>
            ) : null}
          </div>
        }
      />
      {!answered ? (
        <div class="rv-skip">
          <button class="btn" type="button" onClick={skip}>
            <Icon name="skip_next" />
            スキップ
          </button>
        </div>
      ) : null}
    </section>
  );
}
