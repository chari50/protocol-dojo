import type { ComponentChildren } from "preact";
import type { GlossaryEntry } from "../../core/glossary";

/**
 * One learned term, kept simple (2026-12-02 kengo): the term, a one-line explanation and a
 * field example. The formal name and the source are under 「詳しく」.
 */
export function TermCard({ entry, mark }: { entry: GlossaryEntry; mark?: ComponentChildren }) {
  const h = `gl-${entry.id}`;
  return (
    <article class="gl-card" aria-labelledby={h} data-term-id={entry.id}>
      <div class="gl-word">
        <h2 id={h}>{entry.word.ja}</h2>
        <span lang="en">{entry.word.en}</span>
        {mark}
      </div>
      <p class="gl-def">{entry.definition}</p>
      <div class="gl-ex">
        <p class="gl-label">現場の例</p>
        <p>{entry.field_example}</p>
      </div>
      <details class="gl-more">
        <summary>詳しく</summary>
        <dl>
          <dt>正式な名前</dt>
          <dd>{entry.word.spec_id}</dd>
          <dt>出典</dt>
          <dd>{entry.source}</dd>
        </dl>
        <p class="gl-id mono">
          {entry.id} v{entry.version}
        </p>
      </details>
    </article>
  );
}
