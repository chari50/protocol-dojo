import { useState } from "preact/hooks";
import type { Unit } from "../../../../content";
import { checkChoiceIndex } from "../../../../content/concepts";
import { units as allUnits } from "../../../../content/load";
import { type BacktrackRow, backtrackOffer } from "../../../../core/progress/backtrack";
import { Icon, type IconName } from "../../../parts/Icon";
import { BacktrackPanel } from "../../BacktrackPanel";
import { ReportIssue } from "../../ReportIssue";
import type { UnitViewProps } from "../../registry";
import type { CheckContent, WholeChoice } from "./content";
import { statementOrder } from "./order";

/**
 * The 確認 step shared by every unit view (wordorder, drill, reading). The content
 * (statements, whole answers) is read by parseCheck in ./content.ts.
 * Statements are shown in a deterministic shuffled order (./order.ts); every event
 * records the file index, so the order on screen never changes what is stored.
 */
const WHOLE_ICONS: Record<WholeChoice["id"], IconName> = {
  none: "check",
  undecidable: "help",
  missing: "playlist_add",
};

/** Feedback after a whole answer that is not the answer. */
function wholeFeedback(
  id: WholeChoice["id"],
  answer: WholeChoice | undefined,
  noun: string,
  undecidable?: string,
): string {
  if (id === "none" && answer?.id === "undecidable")
    return `「誤りはない」とも言い切れません。この情報だけで、どれが正しいか決められるか考えましょう。`;
  if (id === "none") return `誤っている${noun}が1つあります。1つずつ、触るで見たことと比べましょう。`;
  if (id === "undecidable" && undecidable) return undecidable;
  if (id === "undecidable")
    return `実は、この情報で決められます。触るで見たことを思い出して、${noun}を1つずつ確かめましょう。`;
  return `惜しいです。はっきり誤っている${noun}が、ほかに1つあります。`;
}

/** Feedback after tapping a statement that is not the answer. */
function statementFeedback(answer: WholeChoice | undefined, noun: string): string {
  if (!answer) return `その${noun}は合っています。ほかの${noun}も見てみましょう。`;
  return `その${noun}だけでは、誤りとは言い切れません。ほかの${noun}と、下の選択肢も見てみましょう。`;
}

interface CheckState {
  fixed: boolean;
  checkedOk: readonly number[];
  wrongAnswers: number;
  variant: { id: string };
}

export function CheckPanel({
  unit,
  c,
  s,
  emit,
  t = (x) => x,
}: {
  unit: Pick<
    Unit,
    | "claim_noun"
    | "id"
    | "title"
    | "content_ver"
    | "sections"
    | "claims"
    | "choice_concepts"
    | "teaches"
    | "introduces"
  >;
  c: CheckContent;
  s: CheckState;
  emit: UnitViewProps["emit"];
  t?: (text: string) => string;
}) {
  const noun = unit.claim_noun;
  const [fb, setFb] = useState("");
  // 段階2: the words of the latest wrong choice (kept on screen only; nothing is stored).
  const [offer, setOffer] = useState<readonly BacktrackRow[]>([]);
  const wholeAnswer = c.whole.find((w) => w.correct);
  // The item's place in the 確認 list (from 0): what choice_concepts and reports refer to.
  const withChoice = (payload: Record<string, unknown>) => {
    const i = checkChoiceIndex(unit, payload);
    return i === null ? payload : { ...payload, choice_index: i };
  };
  /** After a wrong answer: offer the chosen item's words (file index) and record that they were shown. */
  const offerFor = (payload: Record<string, unknown>) => {
    const i = checkChoiceIndex(unit, payload);
    const rows = i === null ? [] : backtrackOffer(unit, i, allUnits);
    setOffer(rows);
    if (rows.length === 0) return;
    const first = rows.find((r) => r.to_unit)?.to_unit;
    emit({
      type: "backtrack_offered",
      variant_id: s.variant.id,
      payload: {
        from_step: "check",
        concepts: rows.map((r) => r.concept_id),
        ...(first ? { to_unit: first } : {}),
      },
    });
  };
  const hint = () =>
    emit({
      type: "hint_used",
      variant_id: s.variant.id,
      payload: { level: Math.min(3, s.wrongAnswers + 1) },
    });
  const tap = (i: number) => {
    if (s.fixed) return;
    const correct = c.statements[i]?.correct === true;
    emit({
      type: "check_answer",
      variant_id: s.variant.id,
      payload: withChoice(
        correct ? { answer: `statement-${i}`, correct, fixed: true } : { answer: `statement-${i}`, correct },
      ),
    });
    if (!correct) {
      hint();
      setFb(statementFeedback(wholeAnswer, noun));
      offerFor({ answer: `statement-${i}` });
    } else setFb("");
  };
  const pressWhole = (w: WholeChoice) => {
    if (s.fixed) return;
    emit({
      type: "check_answer",
      variant_id: s.variant.id,
      payload: withChoice(
        w.correct ? { answer: w.id, correct: true, fixed: true } : { answer: w.id, correct: false },
      ),
    });
    if (!w.correct) {
      hint();
      setFb(wholeFeedback(w.id, wholeAnswer, noun, c.undecidable));
      offerFor({ answer: w.id });
    } else setFb("");
  };
  const fix = (
    <>
      {splitMarks(t(c.fix)).map((part, k) =>
        k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>,
      )}
    </>
  );
  return (
    <div class="wo-step">
      <p class="wo-q">{t(c.question)}</p>
      <div class="wo-ai">
        <div class="wo-ai-head">
          <Icon name="smart_toy" />
          AIの回答<span class="who">{t(c.asked)}</span>
        </div>
        {statementOrder(c.statements.length, unit.id, s.variant.id).map((i, shown) => {
          const st = c.statements[i] as CheckContent["statements"][number];
          const isWrong = s.fixed && st.correct;
          // When the answer is 「この情報では決められない」, no statement is shown as right.
          const isOk = wholeAnswer
            ? s.fixed && wholeAnswer.id === "none"
            : s.checkedOk.includes(i) || (s.fixed && !st.correct);
          return (
            <button
              key={st.text}
              type="button"
              class={`wo-stmt${isWrong ? " is-wrong" : ""}${isOk ? " is-ok" : ""}`}
              aria-disabled={s.fixed}
              data-item={i}
              onClick={() => tap(i)}
            >
              <span class="ln">{shown + 1}</span>
              <span class="tx">
                {isWrong ? (
                  <>
                    <span class="old">{t(st.text)}</span>
                    <span class="new">
                      <span class="lab">正しい指示</span>
                      {fix}
                    </span>
                  </>
                ) : (
                  t(st.text)
                )}
              </span>
              <span class="mk" aria-hidden="true">
                <Icon name={isWrong ? "priority_high" : "check"} />
              </span>
              {isWrong && <span class="vh">（誤っている{noun}）</span>}
              {isOk && !isWrong && <span class="vh">（合っている{noun}）</span>}
            </button>
          );
        })}
      </div>
      {!s.fixed && c.whole.length > 0 && (
        <div class="wo-whole">
          {c.whole.map((w) => (
            <button key={w.id} class="btn" type="button" onClick={() => pressWhole(w)}>
              <Icon name={WHOLE_ICONS[w.id]} />
              {w.text}
            </button>
          ))}
        </div>
      )}
      <p class="wo-fb" aria-live="polite">
        {s.fixed ? "" : fb}
      </p>
      {s.fixed && (
        <div class="wo-fix">
          <p class="yes">
            <Icon name="check_circle-fill" />
            {wholeAnswer ? `そのとおりです。答えは「${wholeAnswer.text}」です。` : "そこです。"}
          </p>
          {wholeAnswer && (
            <p class="wo-fix-do">
              <span class="lab">正しい指示</span>
              {fix}
            </p>
          )}
          <p>{t(c.explain)}</p>
          <ReportIssue unit={unit} />
        </div>
      )}
      {offer.length > 0 && (
        <BacktrackPanel unit={unit} rows={offer} emit={emit} onDismiss={() => setOffer([])} />
      )}
    </div>
  );
}

/** Split text on ==highlight== marks: odd indexes are highlighted. */
function splitMarks(text: string): string[] {
  return text.split("==");
}
