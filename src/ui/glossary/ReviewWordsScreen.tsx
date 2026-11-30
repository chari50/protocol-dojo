import { findConcept, teachingUnit } from "../../content/concepts";
import { units } from "../../content/load";
import { reviewWords } from "../../core/progress/concepts";
import { Icon } from "../parts/Icon";
import { useEvents } from "../shell/log-context";
import { href } from "../shell/router";
import "./review-words.css";

/**
 * 見直すとよい言葉の1枚 (curriculum 0-3 教える人のための機能, D-4 の7): the words the
 * learner missed in a 確認, each with the unit that teaches it, on one screen. Fits one
 * printed page (review-words.css, @media print). Nothing is sent: a senior and the learner
 * look at it together in a 1on1, or print it. No counts are shown (D-1).
 */
export function ReviewWordsScreen() {
  const events = useEvents();
  const words = reviewWords(events, units)
    .map((id) => findConcept(id))
    .filter((c) => c !== undefined);
  return (
    <section class="sheet rw" aria-labelledby="rw-h" style={{ marginTop: 0 }}>
      <p class="eyebrow rw-eyebrow">教える人と見る1枚</p>
      <h1 id="rw-h">見直すとよい言葉</h1>
      <p class="rw-lead">
        確認で迷った言葉と、その言葉を教える単元です。1on1
        で一緒に画面を見るか、印刷して使います。この画面の内容は、どこにも送りません。
      </p>
      {words.length === 0 ? (
        <p class="rw-empty">いまは見直すとよい言葉はありません。確認で迷った言葉があると、ここに出ます。</p>
      ) : (
        <ul class="rw-list">
          {words.map((c) => {
            const u = teachingUnit(c.id, units);
            return (
              <li key={c.id} class="rw-item">
                <h2>
                  <span class="rw-name">{c.name}</span>
                  <span class="rw-state">見直すとよい</span>
                </h2>
                <p class="rw-short">{c.short}</p>
                {c.aliases.site.length > 0 && <p class="rw-site">現場の言葉: {c.aliases.site.join("・")}</p>}
                {u && (
                  <p class="rw-unit">
                    <Icon name="menu_book" />
                    <span>
                      教える単元: <a href={href.unit(u.id)}>{`${u.id} ${u.title}`}</a>
                    </span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div class="rw-actions">
        {words.length > 0 && (
          <button type="button" class="btn" onClick={() => window.print()}>
            <Icon name="print" />
            印刷する
          </button>
        )}
        <a class="btn" href={href.glossary()}>
          用語集に戻る
        </a>
      </div>
    </section>
  );
}
