import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { findConcept } from "../../content/concepts";
import { units } from "../../content/load";
import { wordStates } from "../../core/progress/concepts";
import { PrimerCard } from "../parts/PrimerCard";
import { useEvents } from "../shell/log-context";
import "./concepts.css";

/**
 * 「使う言葉」 at a unit's entrance (curriculum 0-3 段階1, D-4 の1): the unit's `requires`
 * as chips, by name. A chip opens its 前提カード below the row (one at a time). A word
 * the learner missed in an earlier 確認 carries 「見直すとよい」 (wavy line and text); no
 * other state is shown, and nothing is counted.
 */
export function RequiresChips({
  unit,
  onOpen,
}: {
  unit: Pick<Unit, "id" | "requires">;
  /** Called when a card opens (the caller records primer_seen). */
  onOpen: (conceptId: string) => void;
}) {
  const events = useEvents();
  const [open, setOpen] = useState<string | null>(null);
  const list = (unit.requires ?? []).map((id) => findConcept(id)).filter((c) => c !== undefined);
  if (list.length === 0) return null;
  const states = wordStates(events, units);
  const shown = open ? list.find((c) => c.id === open) : undefined;
  const cardId = `primer-${unit.id}`;
  return (
    <div class="req">
      <p class="req-h" id={`req-h-${unit.id}`}>
        使う言葉
        <span class="req-sub">押すと、30秒で確かめられます</span>
      </p>
      <ul class="req-chips" aria-labelledby={`req-h-${unit.id}`}>
        {list.map((c) => {
          const review = states.get(c.id) === "review";
          return (
            <li key={c.id}>
              <button
                type="button"
                class={`req-chip${review ? " is-review" : ""}`}
                aria-expanded={open === c.id}
                aria-controls={open === c.id ? cardId : undefined}
                onClick={() => {
                  const next = open === c.id ? null : c.id;
                  setOpen(next);
                  if (next) onOpen(next);
                }}
              >
                <span class="req-name">{shortName(c.name)}</span>
                {review && <span class="req-state">見直すとよい</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {shown && <PrimerCard concept={shown} fromUnit={unit.id} id={cardId} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A chip leaves out a closing explanation in brackets: 「レジスタ（16ビットの入れ物）」→「レジスタ」. */
export function shortName(name: string): string {
  const cut = name.indexOf("（");
  return cut > 0 && name.endsWith("）") ? name.slice(0, cut) : name;
}
