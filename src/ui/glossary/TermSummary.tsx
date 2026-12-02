import { useEffect, useState } from "preact/hooks";
import { findTerm, learnedTermIds } from "../../core/glossary";
import { Icon } from "../parts/Icon";
import { useLog } from "../shell/log-context";
import "./glossary.css";

/**
 * TermSummary — 「今日の用語」: the unit's term as a plain card (用語・ひとこと説明・現場の例),
 * added to the glossary as soon as it is shown. The term was already named and explained in
 * the unit's body where it first appeared (2026-12-02 kengo), so this is a summary to look
 * back on, not a quiz.
 *
 * Records one `term_added` event ({ term_id, mode: "summary" }) the first time; a term that
 * is already in the glossary records nothing. Must be rendered inside <LogProvider>.
 */
export interface TermSummaryProps {
  termId: string;
  unitId?: string;
  /** Called once the term is in the glossary (also when it already was). */
  onAdded?: () => void;
}

export function TermSummary({ termId, unitId, onAdded }: TermSummaryProps) {
  const log = useLog();
  const entry = findTerm(termId);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    if (!entry) return;
    if (!learnedTermIds(log.all()).includes(termId)) {
      log.append({
        type: "term_added",
        unit_id: unitId ?? null,
        payload: { term_id: termId, mode: "summary" },
      });
      setAnnounce(
        `用語集に「${entry.word.ja}」を追加しました。全部で ${learnedTermIds(log.all()).length} 個です`,
      );
    }
    onAdded?.();
  }, [entry, termId, unitId, log, onAdded]);

  if (!entry) {
    console.error(`TermSummary: unknown term id "${termId}"`);
    return null;
  }
  return (
    <div class="tp">
      <div class="tp-card is-done">
        <span class="tp-added">
          <Icon name="check" />
          用語集に追加
        </span>
        <p class="tp-word">
          <b>{entry.word.ja}</b> <span lang="en">{entry.word.en}</span>
        </p>
        <p class="tp-def">{entry.definition}</p>
        <p class="tp-ex">
          <small>現場の例</small>
          {entry.field_example}
        </p>
      </div>
      <p class="vh" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
