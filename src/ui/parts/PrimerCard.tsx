import { type Concept, teachingUnit, unitRank } from "../../content/concepts";
import { units } from "../../content/load";
import { primerOf } from "../../content/primers";
import { Icon } from "./Icon";
import "./primer.css";

/**
 * 前提カード (curriculum 0-3 段階1): one concept in plain words — `short`, the primer's
 * picture and note, the same thing in other words (現場・IT・英語) and the unit that
 * teaches it. `compact` (a dotted word tapped in the text) leaves out the picture and note.
 * The concept id is never shown. Nothing here moves a state: the caller records the
 * look-up (primer_seen / term_peeked) and that is all.
 */
export function PrimerCard({
  concept,
  fromUnit,
  compact = false,
  id,
  onClose,
}: {
  concept: Concept;
  /** The unit the learner is in: the teaching unit is named relative to it. */
  fromUnit: string;
  compact?: boolean;
  id?: string;
  onClose: () => void;
}) {
  const primer = compact ? undefined : primerOf(concept);
  const teacher = teachingUnit(concept.id, units);
  const { en, site, it } = concept.aliases;
  const others: [string, string][] = [];
  if (site.length) others.push(["現場の言葉", site.join("・")]);
  if (it) others.push(["IT の言葉", it]);
  if (en) others.push(["英語", en]);
  let where: string | null = null;
  if (teacher && teacher.id !== fromUnit) {
    where =
      unitRank(teacher.id) < unitRank(fromUnit)
        ? `この言葉を教える単元: ${teacher.id} ${teacher.title}`
        : `あとの単元 ${teacher.id} で詳しく学びます。`;
  }
  const headId = id ? `${id}-h` : undefined;
  return (
    <section class={`primer${compact ? " is-compact" : ""}`} id={id} aria-labelledby={headId}>
      <div class="primer-head">
        <h3 id={headId}>{concept.name}</h3>
        <button class="icon-btn primer-close" type="button" onClick={onClose}>
          <Icon name="close" />
          <span class="vh">閉じる</span>
        </button>
      </div>
      <p class="primer-short">{concept.short}</p>
      {primer?.figure && (
        <pre class="primer-fig" role="img" aria-label={primer.figure.label}>
          {primer.figure.lines.join("\n")}
        </pre>
      )}
      {primer?.note && <p class="primer-note">{primer.note}</p>}
      {others.length > 0 && (
        <dl class="primer-alias">
          {others.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {where && (
        <p class="primer-where">
          <Icon name="menu_book" />
          {where}
        </p>
      )}
    </section>
  );
}
