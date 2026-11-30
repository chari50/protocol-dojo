import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { findConcept } from "../../content/concepts";
import type { BacktrackRow } from "../../core/progress/backtrack";
import { Icon } from "../parts/Icon";
import { PrimerCard } from "../parts/PrimerCard";
import { href } from "../shell/router";
import type { UnitViewProps } from "./registry";
import "./backtrack.css";

/**
 * After a wrong 確認 answer (curriculum 0-3 段階2, D-4 の3): up to two words that may be
 * where the learner stumbled, each with 「30秒で確かめる」 (the 前提カード) and, when an
 * earlier unit teaches it, 「1-7 へ（約5分）」. 「このまま続ける」 has the same size: nothing
 * is locked. One link to the 確認's source (its claims). No state of the word is shown
 * here, and nothing is counted. Following a link records backtrack_taken.
 */
export function BacktrackPanel({
  unit,
  rows,
  emit,
  onDismiss,
}: {
  unit: Pick<Unit, "id" | "claims">;
  rows: readonly BacktrackRow[];
  emit: UnitViewProps["emit"];
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const source = checkSource(unit.claims);
  const list = rows.flatMap((r) => {
    const c = findConcept(r.concept_id);
    return c ? [{ ...r, concept: c }] : [];
  });
  if (list.length === 0) return null;
  const headId = `bt-h-${unit.id}`;
  return (
    <section class="bt" aria-labelledby={headId} data-testid="backtrack">
      <p class="bt-h" id={headId}>
        <Icon name="lightbulb" />
        つまずきの元かもしれない言葉
      </p>
      <ul class="bt-list">
        {list.map((r) => {
          const cardId = `bt-card-${unit.id}-${r.concept_id}`;
          const isOpen = open === r.concept_id;
          return (
            <li key={r.concept_id} class="bt-row">
              <p class="bt-name">{r.concept.name}</p>
              <div class="bt-acts">
                <button
                  type="button"
                  class="btn bt-btn"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? cardId : undefined}
                  onClick={() => {
                    setOpen(isOpen ? null : r.concept_id);
                    if (!isOpen)
                      emit({
                        type: "backtrack_taken",
                        payload: { from_step: "check", concept_id: r.concept_id, to: "primer" },
                      });
                  }}
                >
                  30秒で確かめる
                </button>
                {r.to_unit && (
                  <a
                    class="btn bt-btn"
                    href={href.unit(r.to_unit)}
                    onClick={() =>
                      emit({
                        type: "backtrack_taken",
                        payload: {
                          from_step: "check",
                          concept_id: r.concept_id,
                          to: "unit",
                          to_unit: r.to_unit,
                        },
                      })
                    }
                  >
                    {r.to_unit} へ（約5分）
                    <Icon name="arrow_forward" />
                  </a>
                )}
              </div>
              {!r.to_unit && r.later && <p class="bt-later">あとで {r.later} で詳しく学びます。</p>}
              {isOpen && (
                <PrimerCard
                  concept={r.concept}
                  fromUnit={unit.id}
                  id={cardId}
                  onClose={() => setOpen(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" class="btn bt-btn bt-go" onClick={onDismiss}>
        このまま続ける
      </button>
      {source && (
        <p class="bt-src">
          <a href={source.url} target="_blank" rel="noopener noreferrer">
            出典で確かめる: {source.name}
            <span class="vh">（別のタブで開きます）</span>
          </a>
        </p>
      )}
    </section>
  );
}

/**
 * The one source link of a 確認: the first `spec` claim (a standard, with its name and
 * section), else the first claim. `source` is "name §section https://…".
 */
export function checkSource(claims: Unit["claims"] | undefined): { name: string; url: string } | null {
  const c = claims?.find((x) => x.kind === "spec") ?? claims?.[0];
  if (!c) return null;
  const m = /(https?:\/\/\S+)\s*$/.exec(c.source);
  if (!m?.[1]) return null;
  const name = c.source.slice(0, m.index).trim();
  return { name: name || m[1], url: m[1] };
}
