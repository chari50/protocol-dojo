import { useState } from "preact/hooks";
import { findTerm, glossary, learnedEntries, learnedThemes } from "../../core/glossary";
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
          {learned.length > 0 && <p class="gl-count">学んだ用語 {learned.length}語</p>}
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
            単元を1つ終えるたびに、ここに1語ずつ増えます。たまった用語は「AIに渡す」で、AIへの規則としてまとめて渡せます。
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
          <ul class="gl-list">
            {learned.map((e) => (
              <li key={e.id}>
                <TermCard entry={e} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
