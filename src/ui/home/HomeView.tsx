import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Unit } from "../../content/schema";
import { THEMES } from "../../content/schema";
import type { LearnerEvent } from "../../core/log";
import {
  nextStep,
  openedSegments,
  segmentOfTheme,
  stepUnit,
  themeComplete,
  totals,
} from "../../core/progress/next-step";
import { BuildingCutaway, SEGMENT_LABELS } from "../parts/building";
import { Icon, type IconName } from "../parts/Icon";
import { href } from "../shell/router";
import "./home.css";

/** The parts of a unit the home shows. */
export type HomeUnit = Pick<
  Unit,
  "id" | "theme" | "title" | "minutes" | "required" | "hidden" | "goal" | "can_do"
>;

const THEME_ICONS: Record<number, IconName> = {
  1: "route",
  2: "sensors",
  3: "travel_explore",
  4: "straighten",
  5: "schedule",
  6: "cloud_upload",
  7: "monitoring",
  8: "verified_user",
};
const CIRCLED = ["①", "②", "③", "④", "⑤"];
const pad2 = (n: number) => String(n).padStart(2, "0");

interface Props {
  units: readonly HomeUnit[];
  events: readonly LearnerEvent[];
  now: Date;
  /** Shown below the theme list (e.g. 「別の端末で続ける」). */
  extra?: ComponentChildren;
  /** Shown above the totals (ふりかえり日, the answer of a forecast). */
  cards?: ComponentChildren;
  /** 「さっきの問い」 of the unit to resume, in one line. */
  recap?: string | null;
}

/** Home of prototype C. Everything shown is computed from `events` each render. */
export function HomeView({ units, events, now, extra, cards, recap }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);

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

  const others = THEMES.filter((th) => th.no !== curTheme);
  const shown = others.slice(0, 2);
  const rest = others.slice(2);
  const themeState = (no: number) =>
    themeComplete(events, units, no) ? "済み" : no === curTheme ? "いまここ" : "これから";

  return (
    <div class="home">
      <div class="stage home-stage">
        <BuildingCutaway opened={opened} current={curSeg} summary={summary} />
      </div>

      <section class="sheet home-sheet" aria-labelledby="home-h">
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

        <section class="themes" aria-labelledby="th-h">
          <div class="themes-h">
            <h2 id="th-h">8つのテーマ</h2>
            <span>
              いま {curTheme} / {THEMES.length}
            </span>
          </div>
          {THEMES.filter((th) => th.no === curTheme).map((th) => (
            <div class="cur-card" key={th.no}>
              <div>
                <div class="row1">
                  <span class="ic">
                    <Icon name={THEME_ICONS[th.no] ?? "route"} />
                  </span>
                  <span>
                    <span class="no">テーマ {pad2(th.no)}</span>
                    <b>{th.name}</b>
                  </span>
                </div>
                <p class="ds">{th.desc}</p>
                <span class="st">
                  <Icon name="play_circle-fill" />
                  {unit ? `いまここ：${unit.id}` : themeState(th.no)}
                </span>
              </div>
              <div class="thumb" aria-hidden="true">
                <div class="mini-lcd">
                  <span>41BC 0000</span>
                  <span class="big">？℃</span>
                </div>
                <div class="mini-bytes">
                  <i />
                  <i />
                  <i class="b" />
                  <i class="b" />
                </div>
              </div>
            </div>
          ))}
          <ol class="th-list">
            {shown.map((th) => (
              <ThemeRow key={th.no} no={th.no} name={th.name} desc={th.desc} state={themeState(th.no)} />
            ))}
          </ol>
          <ol class="th-list" id="th-rest" hidden={!moreOpen}>
            {rest.map((th) => (
              <ThemeRow key={th.no} no={th.no} name={th.name} desc={th.desc} state={themeState(th.no)} />
            ))}
          </ol>
          <button
            class="more"
            type="button"
            aria-expanded={moreOpen}
            aria-controls="th-rest"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span>{moreOpen ? "閉じる" : `残り${rest.length}テーマを見る`}</span>
            <Icon name="arrow_drop_down" />
          </button>
        </section>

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

function ThemeRow({ no, name, desc, state }: { no: number; name: string; desc: string; state: string }) {
  return (
    <li>
      <span class="ic">
        <Icon name={THEME_ICONS[no] ?? "route"} />
      </span>
      <span class="nm">
        {name}
        <small>{desc}</small>
      </span>
      <span class="st">
        {pad2(no)} · {state}
      </span>
    </li>
  );
}
