import type { ComponentChildren } from "preact";
import type { GlossaryEntry } from "../../core/glossary";

/** One learned term: the word, the AI's usual mistake and the rule up front; the rest under 「詳しく」. */
export function TermCard({ entry, mark }: { entry: GlossaryEntry; mark?: ComponentChildren }) {
  const h = `gl-${entry.id}`;
  return (
    <article class="gl-card" aria-labelledby={h} data-term-id={entry.id}>
      <div class="gl-word">
        <h2 id={h}>{entry.word.ja}</h2>
        <span lang="en">{entry.word.en}</span>
        {mark}
      </div>
      <div class="gl-mistake">
        <p class="gl-label">AIがよく間違える点</p>
        <p>{entry.ai_mistake}</p>
      </div>
      <div class="gl-rule">
        <p class="gl-label">AIへの規則</p>
        <p>{entry.ai_rule}</p>
      </div>
      <details class="gl-more">
        <summary>詳しく</summary>
        <dl>
          <dt>定義</dt>
          <dd>{entry.definition}</dd>
          <dt>設備の例</dt>
          <dd>{entry.field_example}</dd>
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
