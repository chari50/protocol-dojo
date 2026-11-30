import type { ComponentChildren } from "preact";
import type { Unit } from "../../content/schema";
import { THEMES } from "../../content/schema";
import type { LearnerEvent } from "../../core/log";
import { nextStep, openedSegments, segmentOfTheme, stepUnit, totals } from "../../core/progress/next-step";
import { BuildingCutaway, SEGMENT_LABELS } from "../parts/building";
import { Icon } from "../parts/Icon";
import { href } from "../shell/router";
import { CourseMap } from "./CourseMap";
import "./home.css";

/** The parts of a unit the home shows. */
export type HomeUnit = Pick<
  Unit,
  "id" | "theme" | "title" | "minutes" | "required" | "hidden" | "goal" | "can_do"
>;

/** The whole course in one plain sentence, shown at the top of the home. */
export const COURSE_LEAD = "現場の温度1つを、クラウドに届くまで順に追いかけます。";

const CIRCLED = ["①", "②", "③", "④", "⑤"];

interface Props {
  units: readonly HomeUnit[];
  events: readonly LearnerEvent[];
  now: Date;
  /** Shown below 全体の地図 (e.g. 「別の端末で続ける」). */
  extra?: ComponentChildren;
  /** Shown above the totals (ふりかえり日, the answer of a forecast). */
  cards?: ComponentChildren;
  /** 「さっきの問い」 of the unit to resume, in one line. */
  recap?: string | null;
}

/** Home of prototype C. Everything shown is computed from `events` each render. */
export function HomeView({ units, events, now, extra, cards, recap }: Props) {
  const step = nextStep(events, units, now);
  const inner = step.kind === "welcome_back" ? step.then : step;
  const unit = stepUnit(step);
  const t = totals(events);
  const opened = openedSegments(events, units);
  const openedCount = opened.filter(Boolean).length;

  const allDone = inner.kind === "weekly_ai_error";
  const empty = inner.kind === "empty";
  const curTheme = unit && unit.theme >= 1 ? unit.theme : allDone ? 8 : 1;
  const curThemeName = THEMES.find((th) => th.no === curTheme)?.name ?? "全体像";
  const segOfTheme = segmentOfTheme(curTheme);
  const curSeg = allDone || empty ? null : segOfTheme;

  const summary = allDone
    ? `5区間中${openedCount}区間開通。すべての単元を終えました`
    : `5区間中${openedCount}区間開通。いまは${curThemeName}`;

  return (
    <div class="home">
      <div class="stage home-stage">
        <BuildingCutaway opened={opened} current={curSeg} summary={summary} />
      </div>

      <section class="sheet home-sheet" aria-labelledby="home-h">
        <p class="home-lead">{COURSE_LEAD}</p>
        {unit ? (
          <div class="home-goal">
            <Icon name="flag-fill" />
            <div>
              <p class="eyebrow">次の5分で身につくこと（{unit.id}）</p>
              <h1 id="home-h">{unit.goal}</h1>
              <p class="goal-lv">
                <Icon name="military_tech" />
                <span>到達の目安：{unit.can_do}</span>
              </p>
              {inner.kind === "resume" && recap ? (
                <p class="goal-lv home-recap">
                  <Icon name="history" />
                  <span>さっきの問い：{recap}</span>
                </p>
              ) : null}
            </div>
          </div>
        ) : allDone ? (
          <div class="home-goal">
            <Icon name="check_circle-fill" />
            <div>
              <p class="eyebrow">次の5分で身につくこと</p>
              <h1 id="home-h">今週出会ったAIの誤りを、もう一度見直せます</h1>
              <p class="goal-lv">
                <Icon name="military_tech" />
                <span>到達の目安：同じ誤りを、次は自分で指摘できる</span>
              </p>
            </div>
          </div>
        ) : (
          <div class="home-empty">
            <h1 id="home-h">単元を準備しています</h1>
            <p>
              最初の単元ができあがると、ここに「次の5分で身につくこと」が表示されます。それまでは、画面の見本を開いて操作を試せます。
            </p>
            <p>
              <a class="btn" href={href.unit("sample")}>
                画面の見本を開く
              </a>
            </p>
          </div>
        )}

        {cards}

        <ul class="totals" aria-label="これまでの合計">
          <li>
            <b>{t.spotted}</b>
            <span>見抜いた誤り</span>
          </li>
          <li>
            <b>{t.fixed}</b>
            <span>直した誤り</span>
          </li>
          <li>
            <b>{t.terms}</b>
            <span>用語</span>
          </li>
        </ul>
        <p class="totals-note">
          <Icon name="trending_flat" />
          この数字は増えるだけで、減ることはありません。
        </p>

        {!empty ? (
          <p class="where">
            <Icon name="location_on-fill" />
            <span>
              {allDone ? (
                <>すべてのテーマの単元を終えました。</>
              ) : (
                <>
                  いまはテーマ{curTheme}「<b>{curThemeName}</b>」
                  {unit ? <>の {unit.id} です。</> : <>です。</>}
                  {segOfTheme ? (
                    <>
                      絵の {CIRCLED[segOfTheme - 1]} {SEGMENT_LABELS[segOfTheme - 1]} の区間にあたります。
                    </>
                  ) : null}
                </>
              )}
            </span>
          </p>
        ) : null}

        <CourseMap units={units} events={events} now={now} />

        {extra}

        <div class="home-dock">
          <div class="home-dock-row">
            {unit ? (
              <a class="primary" href={href.unit(unit.id)}>
                <span class="txt">
                  <span class="k">
                    {inner.kind === "resume" ? "続き" : "次"}：{unit.id}
                  </span>
                  <span class="ttl">{unit.title}</span>
                </span>
                <span class="min">約{unit.minutes}分</span>
              </a>
            ) : allDone ? (
              <a class="primary" href={href.reflect()}>
                <span class="txt">
                  <span class="k">ふりかえり</span>
                  <span class="ttl">今週のAIの誤り</span>
                </span>
                <span class="min">約5分</span>
              </a>
            ) : null}
            <a class="quick" href={href.quick()}>
              <Icon name="timer" />
              30秒だけ
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
