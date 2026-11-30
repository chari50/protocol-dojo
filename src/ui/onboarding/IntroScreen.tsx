import { findUnit, firstCourseUnit, units } from "../../content/load";
import { currentStep, isInProgress } from "../../core/progress/unit-step";
import { AhuCutaway } from "../parts/ahu";
import { BuildingAir } from "../parts/building";
import { Icon } from "../parts/Icon";
import { RoutePath } from "../parts/route-path";
import { useEvents, useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { introContent } from "./intro-content";
import "./onboarding.css";

export const INTRO_UNIT = "u0";

/**
 * U0 (about 1 minute), shown when the app opens with an empty log. Two pages, buttons
 * only: the building (空調機・還気), then AHU-1 and its return-air temperature, then the
 * first required unit in course order.
 * Nothing is written until the learner presses a button, so just opening the app
 * (or arriving to import a link) leaves the log empty.
 */
export function IntroScreen() {
  const log = useLog();
  const events = useEvents();
  const u0 = findUnit(INTRO_UNIT);
  const first = firstCourseUnit(units);
  if (!u0) return null;
  const c = introContent(u0);
  const page = isInProgress(events, u0.id) && currentStep(events, u0.id) >= 2 ? 2 : 1;

  const toPage = (n: 1 | 2) => {
    if (!isInProgress(log.all(), u0.id))
      log.append({ type: "unit_started", unit_id: u0.id, content_ver: u0.content_ver });
    log.append({ type: "step_entered", unit_id: u0.id, content_ver: u0.content_ver, payload: { step: n } });
    window.scrollTo(0, 0);
  };
  const start = () => {
    if (!isInProgress(log.all(), u0.id))
      log.append({ type: "unit_started", unit_id: u0.id, content_ver: u0.content_ver });
    log.append({ type: "unit_completed", unit_id: u0.id, content_ver: u0.content_ver });
    location.hash = first ? href.unit(first.id) : href.home();
  };

  const unitTerm = c.terms[0];
  const returnTerm = c.terms[1];
  const summary = `建物の断面図。機械室や屋上に${unitTerm?.word ?? "空調機"}があり、整えた空気を各部屋に送っています。部屋からは${returnTerm?.word ?? "還気"}が空調機に戻ります。`;

  return (
    <div class="intro" data-page={page}>
      <div class="stage intro-stage">
        {page === 1 ? (
          <BuildingAir
            summary={summary}
            unitLabel={unitTerm?.word ?? "空調機"}
            returnLabel={returnTerm?.word ?? "還気"}
          />
        ) : (
          <div class="intro-ahu">
            <AhuCutaway />
            <p class="intro-cap" aria-hidden="true">
              AHU-1 · 還気温度
              <br />
              ふだんは 22℃ 前後
            </p>
          </div>
        )}
      </div>

      <section class="sheet intro-sheet" aria-labelledby="intro-h">
        <p class="eyebrow">
          {u0.title}　{page} / 2
        </p>
        {page === 1 ? (
          <>
            <h1 id="intro-h">{c.lead}</h1>
            <dl class="intro-terms">
              {c.terms.map((t, i) => (
                <div key={t.word} class={i === 1 ? "is-return" : "is-unit"}>
                  <dt>
                    <span class="sw" aria-hidden="true" />
                    {t.word}
                  </dt>
                  <dd>{t.meaning}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <>
            <h1 id="intro-h">{c.ahuHeading}</h1>
            {c.ahuBody.map((p) => (
              <p class="intro-p" key={p}>
                {p}
              </p>
            ))}
            <p class="intro-bridge">
              <Icon name="route" />
              <span>{c.bridge}</span>
            </p>
            <RoutePath caption="この値が通る道のり" />
            {first ? (
              <div class="intro-next">
                <p class="eyebrow">次の5分で身につくこと（{first.id}）</p>
                <p class="intro-next-goal">{first.goal}</p>
              </div>
            ) : null}
          </>
        )}

        <div class="intro-dock">
          {page === 1 ? (
            <button class="btn solid intro-go" type="button" onClick={() => toPage(2)}>
              次へ
              <Icon name="arrow_forward" />
            </button>
          ) : (
            <>
              <button class="btn intro-back" type="button" onClick={() => toPage(1)}>
                前へ
              </button>
              <button class="btn solid intro-go" type="button" onClick={start} disabled={!first}>
                {first ? `${first.id} を始める（約${first.minutes}分）` : "準備中です"}
                <Icon name="arrow_forward" />
              </button>
            </>
          )}
        </div>

        <p class="intro-import">
          別の端末で学んでいた記録があるときは、
          <a href={href.import()}>ファイルから取り込む</a>
          を選んでください。
        </p>
      </section>
    </div>
  );
}
