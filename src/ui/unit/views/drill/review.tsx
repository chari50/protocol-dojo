import { useEffect, useRef } from "preact/hooks";
import { findUnit } from "../../../../content/load";
import { findTerm } from "../../../../core/glossary";
import { Icon } from "../../../parts/Icon";
import type { UnitViewProps } from "../../registry";
import type { ReviewItem } from "./content";

/**
 * The 用語 step of a unit that adds no word (8-7): one card per 観点, each naming the earlier
 * unit whose word it looks back on. The learner recalls the word, then opens the card to see it
 * with its glossary definition (sim_action `review` with that unit's id). A closed card shows the
 * unit's number only: the label names what is done (読む表の指定), and the unit's title and the word
 * appear once it is opened, so nothing on a closed card gives the word away (L-394・L-401).
 * Opening a card moves the focus to its word, since the button that had it is gone. The cards
 * start closed on every attempt: only the `review` actions of this attempt count, and nothing
 * more is saved (a unit attempt's sim_actions, as every drill step). Nothing is added to
 * the glossary.
 */

/** Units whose card is open, from the unit's sim_action payloads. */
export function reviewedIds(
  actions: readonly Record<string, unknown>[],
  items: readonly ReviewItem[],
): Set<string> {
  const ids = new Set(items.map((i) => i.unitId));
  const out = new Set<string>();
  for (const a of actions)
    if (a.action === "review" && typeof a.unit === "string" && ids.has(a.unit)) out.add(a.unit);
  return out;
}

export function TermReview({
  items,
  opened,
  emit,
  variantId,
}: {
  items: readonly ReviewItem[];
  opened: ReadonlySet<string>;
  emit: UnitViewProps["emit"];
  variantId: string;
}) {
  const justOpened = useRef<string | null>(null);
  useEffect(() => {
    const id = justOpened.current;
    if (!id || !opened.has(id)) return;
    justOpened.current = null;
    document.querySelector<HTMLElement>(`[data-review="${id}"] .au-word`)?.focus();
  }, [opened]);
  return (
    <>
      <div class="wo-tried-h">
        <span>見直す用語</span>
        <span data-testid="review-count">
          {opened.size} / {items.length}
        </span>
      </div>
      <ol class="nc-list au-review" aria-label="見直す用語">
        {items.map((it) => {
          const from = findUnit(it.unitId);
          const entry = from ? findTerm(from.term_id) : undefined;
          const open = opened.has(it.unitId);
          return (
            <li key={it.unitId} class={open ? "ok" : ""} data-review={it.unitId}>
              <span class="mk">
                <Icon name={open ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{it.label}</b>
                <span class="tx">
                  {it.unitId}
                  {open && from ? `「${from.title}」` : ""}で覚えた用語
                </span>
                {open ? (
                  entry && (
                    <span class="tx au-word" tabIndex={-1}>
                      <b>{entry.word.ja}</b>: {entry.definition}
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    class="btn au-open"
                    onClick={() => {
                      justOpened.current = it.unitId;
                      emit({
                        type: "sim_action",
                        variant_id: variantId,
                        payload: { action: "review", unit: it.unitId },
                      });
                    }}
                  >
                    思い出してから開く
                    <span class="vh">（{it.label}）</span>
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/**
 * The review cards with every card open, one line each (「観点（単元「題」で覚えた用語）: 語: 定義」),
 * for `npm run sheet`: what the 用語 step shows once all cards are opened.
 */
export function ReviewSheet({ items }: { items: readonly ReviewItem[] }) {
  return (
    <ul>
      {items.map((it) => {
        const from = findUnit(it.unitId);
        const entry = from ? findTerm(from.term_id) : undefined;
        return (
          <li key={it.unitId}>
            {it.label}（{it.unitId}
            {from ? `「${from.title}」` : ""}で覚えた用語）:{" "}
            {entry ? `${entry.word.ja}: ${entry.definition}` : ""}
          </li>
        );
      })}
    </ul>
  );
}
