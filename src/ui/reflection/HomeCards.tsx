import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { forecastToReveal, reflectionDue } from "../../core/progress/reflection";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { forecastById } from "./forecast";
import "./reflection.css";

/**
 * Cards the home shows above the totals, each computed from the log: the answer of
 * the forecast made on the last ふりかえり日 (from the next day on, until read), and
 * 「今日はふりかえりの日です」 on a ふりかえり日 (unless the primary button already
 * leads there, `allDone`).
 */
export function HomeCards({ units, allDone }: { units: readonly Unit[]; allDone: boolean }) {
  const events = useEvents();
  const now = new Date();
  const f = forecastToReveal(events, now);
  const due = !allDone && reflectionDue(events, units, now);
  return (
    <>
      {f ? <ForecastAnswer theme={f.theme} q={f.q} choice={f.choice} sure={f.sure} /> : null}
      {due ? <ReflectionDayCard /> : null}
    </>
  );
}

function ForecastAnswer({
  theme,
  q,
  choice,
  sure,
}: {
  theme: number;
  q: string;
  choice: number;
  sure: boolean;
}) {
  const log = useLog();
  const [open, setOpen] = useState(false);
  const fq = forecastById(q);
  if (!fq) return null;
  const mine = fq.choices[choice];
  const right = fq.choices[fq.answer];
  const hit = choice === fq.answer;
  return (
    <section class="rf-box rf-home" aria-labelledby="rf-fa-h" data-card="forecast">
      <h2 id="rf-fa-h">
        <Icon name="lightbulb" />
        ふりかえりで立てた予想の答え
      </h2>
      <p class="rf-q">{fq.question}</p>
      {mine ? (
        <p class="rf-note">
          あなたの予想：{mine}（{sure ? "確信あり" : "たぶん"}）
        </p>
      ) : null}
      {open ? (
        <div aria-live="polite">
          <p class="rf-answer">
            <Icon name={hit ? "check_circle-fill" : "info"} />
            <span>
              答えは「<b>{right}</b>」です。{fq.explain}
            </span>
          </p>
          <button
            class="btn"
            type="button"
            onClick={() => log.append({ type: "forecast_seen", payload: { theme } })}
          >
            <Icon name="check" />
            確かめました
          </button>
        </div>
      ) : (
        <button class="btn solid" type="button" onClick={() => setOpen(true)}>
          <Icon name="visibility" />
          答えを見る
        </button>
      )}
    </section>
  );
}

function ReflectionDayCard() {
  const log = useLog();
  return (
    <section class="rf-box rf-home" aria-labelledby="rf-day-h" data-card="reflection">
      <h2 id="rf-day-h">
        <Icon name="event_repeat" />
        今日はふりかえりの日です
      </h2>
      <p>
        単元には数えない5分です。ちがう単元の問いを混ぜて2問解き、AIの回答を点検して、次のテーマを予想します。
      </p>
      <div class="rf-row">
        <a class="btn solid" href={href.reflect()}>
          ふりかえりを始める
        </a>
        <button class="btn" type="button" onClick={() => log.append({ type: "reflection_skipped" })}>
          今回は見送る
        </button>
      </div>
    </section>
  );
}
