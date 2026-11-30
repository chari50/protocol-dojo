import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { nextStep } from "../../core/progress/next-step";
import { warmupItem } from "../../core/progress/reflection";
import type { ReviewItem } from "../../core/progress/review";
import { CuePicker, latestCue } from "../onboarding";
import { Icon } from "../parts/Icon";
import { reviewQuestion } from "../review/questions";
import { ReviewCard } from "../review/ReviewCard";
import { useEvents, useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { unitQuestion } from "./recap";
import "../home/home.css";
import "./reflection.css";

interface Props {
  units: readonly Unit[];
  find: (id: string) => Unit | undefined;
  /** Back to the home (after 「続ける」 when it does not leave the page). */
  onClose: () => void;
}

/**
 * おかえり: shown on the home when the learner comes back after 3 or more local days.
 * It never says how long they were away or how much is waiting. A warm-up question
 * that counts for nothing, the きっかけ to choose again, and 「続ける」.
 */
export function WelcomeBack({ units, find, onClose }: Props) {
  const log = useLog();
  const events = useEvents();
  // Fixed when the screen opens, so answering does not swap the question.
  const [warm] = useState<ReviewItem | null>(() => {
    const i = warmupItem(log.all(), units);
    return i && reviewQuestion(i, find) ? i : null;
  });
  const [warmOpen, setWarmOpen] = useState(true);
  const [answered, setAnswered] = useState(false);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState("");
  const shown = warm && warmOpen ? reviewQuestion(warm, find) : null;

  const step = nextStep(events, units, new Date());
  const inner = step.kind === "welcome_back" ? step.then : step;
  const unit =
    inner.kind === "resume" || inner.kind === "preview" || inner.kind === "next" ? inner.unit : null;
  const recap = inner.kind === "resume" ? unitQuestion(inner.unit, events) : null;
  const cue = latestCue(events);

  const close = () => {
    log.append({ type: "welcome_closed" });
    onClose();
  };

  return (
    <section class="sheet home-sheet rf wb" aria-labelledby="wb-h" style={{ marginTop: 0 }}>
      <h1 id="wb-h" class="rv-h wb-h">
        <Icon name="waving_hand" />
        おかえりなさい
      </h1>
      <p class="rv-lead">
        {warm
          ? "続きの前に、前に正解した考え方を、別の場面で1問だけ思い出してみましょう。この1問は記録に数えません。"
          : "続きから始められます。準備ができたら、下のボタンを押してください。"}
      </p>

      {warm && shown ? (
        <>
          <p class="eyebrow rv-eyebrow">
            <Icon name="timer" />
            ウォームアップ（記録に数えません）
          </p>
          <ReviewCard
            item={warm}
            unit={shown.unit}
            question={shown.question}
            scheduled={find(warm.unit_id)}
            mode="warmup"
            onAnswered={() => setAnswered(true)}
            after={<p class="wb-after">思い出せましたね。準備ができたら、続きに進みましょう。</p>}
          />
          {!answered ? (
            <div class="rv-skip">
              <button class="btn" type="button" onClick={() => setWarmOpen(false)}>
                <Icon name="skip_next" />
                とばす
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      <section class="rf-box wb-cue" aria-labelledby="wb-cue-h">
        <h2 id="wb-cue-h">
          <Icon name="schedule" />
          開くきっかけ
        </h2>
        {chosen ? (
          <p class="cue-done" role="status">
            <Icon name="check_circle-fill" />
            <span>次に開くきっかけを「{chosen}」にしました。</span>
          </p>
        ) : cue ? (
          <p>
            いまのきっかけは「<b>{cue.label}</b>」です。合わなくなっていたら、選び直せます。
          </p>
        ) : (
          <p>開くきっかけを1つ決めておくと、続けやすくなります。</p>
        )}
        {picking ? (
          <CuePicker
            onChosen={(label) => {
              setChosen(label);
              setPicking(false);
            }}
          />
        ) : (
          <button class="btn" type="button" onClick={() => setPicking(true)}>
            <Icon name="edit" />
            {cue || chosen ? "選び直す" : "きっかけを決める"}
          </button>
        )}
      </section>

      {unit ? (
        <section class="rf-box wb-next" aria-labelledby="wb-next-h">
          <h2 id="wb-next-h">
            <Icon name="play_circle-fill" />
            {inner.kind === "resume" ? "続きから" : "次の単元"}
          </h2>
          <p>
            <b>{unit.id}</b> {unit.title}
          </p>
          {recap ? (
            <p class="rf-recap">
              <Icon name="history" />
              <span>
                さっきの問い：<b>{recap}</b>
              </span>
            </p>
          ) : null}
          {inner.kind === "resume" ? <p class="rf-note">止めたステップの最初から始めます。</p> : null}
        </section>
      ) : null}

      <div class="home-dock">
        <div class="home-dock-row">
          {unit ? (
            <a class="primary" href={href.unit(unit.id)} onClick={close}>
              <span class="txt">
                <span class="k">
                  {inner.kind === "resume" ? "続き" : "次"}：{unit.id}
                </span>
                <span class="ttl">{unit.title}</span>
              </span>
              <span class="min">約{unit.minutes}分</span>
            </a>
          ) : inner.kind === "weekly_ai_error" ? (
            <a class="primary" href={href.reflect()} onClick={close}>
              <span class="txt">
                <span class="k">ふりかえり</span>
                <span class="ttl">今週のAIの誤り</span>
              </span>
              <span class="min">約5分</span>
            </a>
          ) : (
            <button class="primary" type="button" onClick={close}>
              <span class="txt">
                <span class="k">続ける</span>
                <span class="ttl">ホームへ</span>
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
