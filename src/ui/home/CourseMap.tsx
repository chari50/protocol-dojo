import { THEME_ABOUT, THEMES } from "../../content/schema";
import type { LearnerEvent } from "../../core/log";
import { courseMap, firstSentence, type MapState } from "../../core/progress/course-map";
import { Icon, type IconName } from "../parts/Icon";
import { href } from "../shell/router";
import type { HomeUnit } from "./HomeView";

export const THEME_ICONS: Record<number, IconName> = {
  1: "route",
  2: "sensors",
  3: "travel_explore",
  4: "straighten",
  5: "schedule",
  6: "cloud_upload",
  7: "monitoring",
  8: "verified_user",
};

const STATE: Record<MapState, { label: string; icon: IconName }> = {
  done: { label: "済み", icon: "check_circle-fill" },
  now: { label: "いま", icon: "play_circle-fill" },
  later: { label: "これから", icon: "radio_button_unchecked" },
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 済み／いま／これから as text plus an icon (never colour alone). */
function StateChip({ state }: { state: MapState }) {
  const s = STATE[state];
  return (
    <span class="map-chip" data-state={state}>
      <Icon name={s.icon} />
      <span>{s.label}</span>
    </span>
  );
}

interface Props {
  units: readonly HomeUnit[];
  events: readonly LearnerEvent[];
  now: Date;
}

/**
 * 「全体の地図」: the 8 themes in recommended order, each with a one-line description
 * and its units (number, title, the first sentence of この5分で学ぶこと, state).
 * Everything comes from the content and the log, so new or renumbered units show up as is.
 */
export function CourseMap({ units, events, now }: Props) {
  const map = courseMap(events, units, THEMES, now);
  const cur = map.find((t) => t.state === "now");
  return (
    <section class="map" aria-labelledby="map-h">
      <div class="themes-h">
        <h2 id="map-h">全体の地図</h2>
        {cur ? (
          <span>
            いまテーマ {cur.no} / {map.length}
          </span>
        ) : null}
      </div>
      <p class="map-lead">上から順に進みます。1回5分の単元を、テーマごとにいくつか学びます。</p>
      <ol class="map-themes">
        {map.map((th) => (
          <li
            class="map-theme"
            data-state={th.state}
            key={th.no}
            aria-current={th.state === "now" ? "step" : undefined}
          >
            <div class="map-th-head">
              <span class="ic">
                <Icon name={THEME_ICONS[th.no] ?? "route"} />
              </span>
              <h3>
                <span class="no">テーマ {pad2(th.no)}</span>
                <span class="nm">{th.name}</span>
              </h3>
              {th.units.length ? <StateChip state={th.state} /> : null}
            </div>
            <p class="map-about">{THEME_ABOUT[th.no]}</p>
            {th.units.length ? (
              <ol class="map-units" aria-label={`テーマ${th.no}「${th.name}」の単元`}>
                {th.units.map(({ unit, state }) => (
                  <li key={unit.id}>
                    <a
                      class="map-unit"
                      data-state={state}
                      href={href.unit(unit.id)}
                      aria-current={state === "now" ? "step" : undefined}
                    >
                      <span class="u-no">{unit.id}</span>
                      <span class="u-txt">
                        <b>{unit.title}</b>
                        <small>{firstSentence(unit.goal)}</small>
                      </span>
                      <StateChip state={state} />
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <p class="map-soon">
                <Icon name="hourglass_empty" />
                <span>準備中です</span>
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
