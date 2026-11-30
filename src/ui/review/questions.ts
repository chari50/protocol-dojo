import type { Unit } from "../../content";
import type { ReviewItem } from "../../core/progress/review";
import { type CheckContent, parseCheck } from "../unit/views/drill/content";

/**
 * What a review card shows. Review items come from frontmatter (review_q, variants);
 * a unit's sim may render some of its review_q ids itself (registerReviewQuestion).
 * Every other id is asked as the unit's 確認 question again, read from the body with
 * the shared convention (paragraph, "> 質問:", "- [x]" list, "> 正しい指示:", "> 解説:"),
 * so a new unit gets review questions without code.
 */
export interface ReviewChoice {
  text: string;
  correct: boolean;
}

export interface ReviewQuestion {
  /** The question, one or two sentences. */
  prompt: string;
  /** When set, the choices are an AI answer to this question (find the wrong statement). */
  asked?: string;
  /** Lines shown above the choices, such as register values. */
  facts?: string[];
  choices: ReviewChoice[];
  /** One sentence why, shown after answering. */
  explain: string;
  /** The correct instruction (==marks== highlight), for an AI-answer question. */
  fix?: string;
  /** Offered behind 「どのあたり？」. A hinted correct answer does not earn ◐. */
  hint?: string;
}

export type ReviewQuestionFn = (unit: Unit, item: ReviewItem) => ReviewQuestion | null;

const providers = new Map<string, ReviewQuestionFn>();

/** A sim renders some of its review_q ids itself. Return null for the ids it leaves to 確認. */
export function registerReviewQuestion(sim: string, fn: ReviewQuestionFn): void {
  if (providers.has(sim)) throw new Error(`review question for "${sim}" is already registered`);
  providers.set(sim, fn);
}

/** Rotate the choices by the attempt, so the answer is not always in the same place. */
export function rotate<T>(list: readonly T[], k: number): T[] {
  if (!list.length) return [];
  const i = ((k % list.length) + list.length) % list.length;
  return [...list.slice(i), ...list.slice(0, i)];
}

/**
 * The unit's 確認 asked again; null if the body does not follow the convention.
 * The AI answer's statements rotate by attempt; whole answers (「誤りはない」 and the
 * like) stay last, as on the unit screen.
 */
export function checkQuestion(unit: Unit, item: ReviewItem): ReviewQuestion | null {
  let c: CheckContent;
  try {
    c = parseCheck(unit.sections.確認 ?? "");
  } catch {
    return null;
  }
  return {
    prompt: c.question,
    asked: c.asked,
    choices: [
      ...rotate(c.statements, item.attempt),
      ...c.whole.map(({ text, correct }) => ({ text, correct })),
    ],
    explain: c.explain,
    fix: c.fix,
  };
}

/** The question for a review item, or null when it cannot be shown. */
export function reviewQuestion(
  item: ReviewItem,
  find: (id: string) => Unit | undefined,
): { unit: Unit; question: ReviewQuestion } | null {
  const unit = find(item.item_unit);
  if (!unit) return null;
  let question: ReviewQuestion | null = null;
  try {
    question = providers.get(unit.sim)?.(unit, item) ?? checkQuestion(unit, item);
  } catch {
    question = null;
  }
  return question ? { unit, question } : null;
}
