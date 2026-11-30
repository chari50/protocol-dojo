import { useEffect, useState } from "preact/hooks";
import { THEMES } from "../../content";
import { findUnit, units } from "../../content/load";
import { canReflect, forecastMadeToday, mixedReview, nextTheme } from "../../core/progress/reflection";
import type { ReviewItem } from "../../core/progress/review";
import { Icon } from "../parts/Icon";
import { reviewQuestion } from "../review/questions";
import { ReviewCard } from "../review/ReviewCard";
import { useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { AiCheck, type CheckSource } from "./AiCheck";
import { type ForecastQuestion, forecastFor } from "./forecast";
import "../review/review.css";
import "./reflection.css";

type Phase = "review" | "check" | "forecast" | "done";
const PARTS: { phase: Phase; name: string }[] = [
  { phase: "review", name: "混ぜた復習" },
  { phase: "check", name: "AIの回答の点検" },
  { phase: "forecast", name: "次のテーマの予想" },
];

/**
 * ふりかえり（約5分）: not a unit. Two mixed review questions, a check of an AI answer
 * (the learner's own, or a prepared one), and one forecast about the next theme whose
 * answer is shown on a later day. Fixed when the screen opens; ends with reflection_done.
 */
export function ReflectionScreen() {
  const log = useLog();
  const [ok] = useState(() => canReflect(log.all(), units));
  const [items] = useState<ReviewItem[]>(() =>
    mixedReview(log.all(), units, new Date()).filter((i) => reviewQuestion(i, findUnit) !== null),
  );
  const [fq] = useState<ForecastQuestion | null>(() => {
    if (forecastMadeToday(log.all(), new Date())) return null;
    const t = nextTheme(log.all(), units);
    return (t !== null && forecastFor(t)) || null;
  });
  const [phase, setPhase] = useState<Phase>("review");
  const [idx, setIdx] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [cardDone, setCardDone] = useState(false);
  const [check, setCheck] = useState<CheckSource>("none");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase, idx]);

  if (!ok) {
    return (
      <section class="sheet rv rf" aria-labelledby="rf-h" style={{ marginTop: 0 }}>
        <h1 id="rf-h" class="rv-h">
          ふりかえり
        </h1>
        <p class="rv-lead">単元を1つ終えると、ふりかえりができるようになります。</p>
        <a class="btn solid" href={href.home()}>
          ホームへ戻る
        </a>
      </section>
    );
  }

  const item = items[idx];
  const shown = item ? reviewQuestion(item, findUnit) : null;
  const nextCard = () => {
    setCardDone(false);
    if (idx + 1 < items.length) setIdx(idx + 1);
    else setPhase("check");
  };
  const toDone = () => setPhase("done");
  const partNo = PARTS.findIndex((p) => p.phase === phase);

  return (
    <section class="sheet rv rf" aria-labelledby="rf-h" style={{ marginTop: 0 }} data-phase={phase}>
      <p class="eyebrow rv-eyebrow">
        <Icon name="event_repeat" />
        ふりかえり（約5分・単元には数えません）
      </p>
      {partNo >= 0 ? (
        <p class="rf-kicker">
          <span class="no">
            {partNo + 1} / {PARTS.length}
          </span>
          {PARTS[partNo]?.name}
        </p>
      ) : null}

      {phase === "review" ? (
        <>
          <h1 id="rf-h" class="rv-h">
            ちがう単元の問いを、混ぜて解きます
          </h1>
          {item && shown ? (
            <>
              <p class="rv-lead">
                問題 {idx + 1} / {items.length}
                。どの単元の問いかを先に知らずに解くと、使い分ける力がつきます。
              </p>
              <ReviewCard
                key={`${item.unit_id}:${item.q}`}
                item={item}
                unit={shown.unit}
                question={shown.question}
                scheduled={findUnit(item.unit_id)}
                mode="reflection"
                onAnswered={() => {
                  setAnswered((n) => n + 1);
                  setCardDone(true);
                }}
                after={
                  <div class="rv-pair one">
                    <button class="btn solid" type="button" onClick={nextCard}>
                      次へ
                      <Icon name="arrow_forward" />
                    </button>
                  </div>
                }
              />
              {!cardDone ? (
                <div class="rv-skip">
                  <button class="btn" type="button" onClick={nextCard}>
                    <Icon name="skip_next" />
                    とばす
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <p class="rv-lead">今日の復習は、もう済んでいます。次の点検に進みましょう。</p>
              <div class="rv-pair one">
                <button class="btn solid" type="button" onClick={() => setPhase("check")}>
                  次へ
                  <Icon name="arrow_forward" />
                </button>
              </div>
            </>
          )}
        </>
      ) : null}

      {phase === "check" ? (
        <>
          <h1 id="rf-h" class="rv-h">
            AIの回答を点検します
          </h1>
          <AiCheck
            onDone={(src) => {
              setCheck(src);
              setPhase(fq ? "forecast" : "done");
            }}
          />
        </>
      ) : null}

      {phase === "forecast" && fq ? <ForecastStep q={fq} onDone={toDone} /> : null}

      {phase === "done" ? <Done review={answered} check={check} forecast={fq !== null} /> : null}
    </section>
  );
}

function ForecastStep({ q, onDone }: { q: ForecastQuestion; onDone: () => void }) {
  const log = useLog();
  const [picked, setPicked] = useState<number | null>(null);
  const theme = THEMES.find((t) => t.no === q.theme);
  const decide = (sure: boolean) => {
    if (picked === null) return;
    log.append({ type: "forecast_made", payload: { theme: q.theme, q: q.id, choice: picked, sure } });
    onDone();
  };
  return (
    <>
      <h1 id="rf-h" class="rv-h">
        次のテーマ「{theme?.name ?? ""}」を予想します
      </h1>
      <p class="rv-lead">答えは明日、ホームでお知らせします。採点はしません。</p>
      <div class="rv-card">
        <h2 class="rv-prompt" id="rf-fq">
          {q.question}
        </h2>
        <fieldset class="rv-choices" aria-labelledby="rf-fq">
          <legend class="vh">選択肢</legend>
          {q.choices.map((c, i) => (
            <button
              key={c}
              type="button"
              class="rv-choice"
              aria-pressed={picked === i}
              onClick={() => setPicked(i)}
            >
              <span class="rb" aria-hidden="true" />
              <span class="tx">{c}</span>
            </button>
          ))}
        </fieldset>
        <div class="rv-pair">
          <button class="btn solid" type="button" disabled={picked === null} onClick={() => decide(true)}>
            確信ありで決定
          </button>
          <button class="btn" type="button" disabled={picked === null} onClick={() => decide(false)}>
            たぶんで決定
          </button>
        </div>
      </div>
    </>
  );
}

function Done({ review, check, forecast }: { review: number; check: CheckSource; forecast: boolean }) {
  const log = useLog();
  // Recorded once, when the last part is finished.
  useEffect(() => {
    log.append({ type: "reflection_done", payload: { review, check } });
  }, [log, review, check]);
  return (
    <div class="rv-done">
      <Icon name="check_circle-fill" />
      <h1 id="rf-h" class="rv-h">
        ふりかえりを終えました。
      </h1>
      <p class="rv-lead">
        {forecast
          ? "予想の答えは、明日ホームに出ます。続きの単元は、いつもどおりホームから始められます。"
          : "続きの単元は、いつもどおりホームから始められます。"}
      </p>
      <a class="btn solid" href={href.home()}>
        ホームへ戻る
      </a>
    </div>
  );
}
