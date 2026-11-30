import { Icon } from "../parts/Icon";
import "./concepts.css";

/**
 * 「教える人へ」 (curriculum 0-3 教える人のための機能): the unit's `mentor_note`, folded,
 * at the end of the unit. For the senior who goes through the unit with a newcomer:
 * what to show on site, common questions, what to say to a common wrong answer.
 */
export function MentorNote({ note }: { note?: string }) {
  if (!note) return null;
  return (
    <details class="mentor">
      <summary>
        <Icon name="school" />
        教える人へ
      </summary>
      <p>{note}</p>
    </details>
  );
}
