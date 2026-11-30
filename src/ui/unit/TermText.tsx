import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { findConcept, markTerms } from "../../content/concepts";
import { PrimerCard } from "../parts/PrimerCard";
import type { UnitViewProps } from "./registry";
import "./concepts.css";

/** The unit steps a dotted word can be tapped in (term_peeked.step). */
export type TextStep = "predict" | "touch" | "check" | "term";

/**
 * A paragraph of a unit's text with its dotted words (curriculum 0-3 段階1, spec 32):
 * the first word in the paragraph that stands for one of the unit's `requires` (the
 * concept's `match` words) is dotted. Tapping it shows the same 前提カード, small, right
 * below the paragraph, and records term_peeked. Only a record: it never changes a state.
 */
export function TermPara({
  text,
  unit,
  step,
  emit,
  class: cls,
}: {
  text: string;
  unit: Pick<Unit, "id" | "requires">;
  step: TextStep;
  emit: UnitViewProps["emit"];
  class?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const parts = markTerms(text, unit.requires ?? []);
  const shown = open ? findConcept(open) : undefined;
  const cardId = `peek-${step}`;
  return (
    <>
      <p class={cls}>
        {parts.map((p, i) =>
          p.concept ? (
            <button
              key={i}
              type="button"
              class="term-tap"
              aria-expanded={open === p.concept}
              aria-controls={open === p.concept ? cardId : undefined}
              onClick={() => {
                const id = p.concept as string;
                const next = open === id ? null : id;
                setOpen(next);
                if (next) {
                  const term = findConcept(id)?.term_id;
                  emit({
                    type: "term_peeked",
                    payload: { ...(term ? { term_id: term } : {}), concept_id: id, step },
                  });
                }
              }}
            >
              {p.text}
            </button>
          ) : (
            p.text
          ),
        )}
      </p>
      {shown && (
        <PrimerCard concept={shown} fromUnit={unit.id} compact id={cardId} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
