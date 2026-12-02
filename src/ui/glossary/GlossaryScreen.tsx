import { useState } from "preact/hooks";
import { units } from "../../content/load";
import { findTerm, glossary, learnedEntries, learnedThemes } from "../../core/glossary";
import { mastery } from "../../core/progress/review";
import { Icon } from "../parts/Icon";
import { MasteryLegend, MasteryMark } from "../review/MasteryMark";
import { useEvents } from "../shell/log-context";
import { href } from "../shell/router";
import { ExportPanel } from "./ExportPanel";
import { TermCard } from "./TermCard";
import "./glossary.css";

/** 用語集: the terms the learner added (computed from term_added events) and the 「AIに渡す」 export. */
export function GlossaryScreen() {
  const events = useEvents();
  const learned = learnedEntries(events, findTerm);
  const [exportOpen, setExportOpen] = useState(false);

  return (
    <section class="sheet gl" aria-labelledby="gl-h" style={{ marginTop: 0 }}>
      <div class="gl-head">
        <div>
          <h1 id="gl-h">用語集</h1>
          {learned.length > 0 && <p class="gl-count">学んだ用語 {learned.length}個</p>}
        </div>
        {learned.length > 0 && (
          <button
            type="button"
            class="btn solid"
            aria-expanded={exportOpen}
            aria-controls="gl-export"
            onClick={() => setExportOpen(!exportOpen)}
          >
            AIに渡す
          </button>
        )}
      </div>

      {learned.length === 0 ? (
        <div class="gl-empty">
          <p>まだ用語がありません。</p>
          <p>
            単元を1つ終えるたびに、その単元の用語が1つずつ増えます。たまった用語は「AIに渡す」で、一覧にしてAIに渡せます。
          </p>
          <a class="btn solid" href={href.home()}>
            ホームで単元を選ぶ
          </a>
        </div>
      ) : (
        <>
          {exportOpen && (
            <div id="gl-export">
              <ExportPanel all={glossary} defaultThemes={learnedThemes(learned)} />
            </div>
          )}
          <MasteryLegend />
          <ul class="gl-list">
            {learned.map((e) => (
              <li key={e.id}>
                <TermCard entry={e} mark={<TermMastery termId={e.id} />} />
              </li>
            ))}
          </ul>
        </>
      )}
      <div class="gl-words">
        <a class="btn" href={href.words()}>
          <Icon name="school" />
          見直すとよい言葉の1枚
        </a>
        <span class="gl-words-sub">教える人と一緒に見るか、印刷して使います</span>
      </div>
    </section>
  );
}

/** The ○◐● of the unit that adds this term (computed from the log). */
function TermMastery({ termId }: { termId: string }) {
  const events = useEvents();
  const unit = units.find((u) => u.term_id === termId && !u.hidden);
  return unit ? <MasteryMark m={mastery(events, unit)} /> : null;
}
