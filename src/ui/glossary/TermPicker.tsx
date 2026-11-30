import { useEffect, useRef, useState } from "preact/hooks";
import { findTerm, type GlossaryEntry, learnedTermIds } from "../../core/glossary";
import { Icon } from "../parts/Icon";
import { useLog } from "../shell/log-context";
import "./glossary.css";

/**
 * TermPicker — 「用語と完了」で、説明に合う語を選んで用語集に入れる部品。
 *
 * Shows the term's definition and 3 word chips. On devices with a fine pointer
 * (mouse / trackpad) it also offers typing the word. A correct answer records one
 * `term_added` event ({ term_id, mode: "chip" | "typed" }), plays a 0.2s
 * "card flies to the glossary" animation (skipped with prefers-reduced-motion)
 * and announces 「用語集に1語追加。全部で N 語」 (aria-live polite).
 * If the term is already in the glossary it shows the added state and records nothing.
 *
 * The unit's 用語 step asks a question above the picker (「…を、何と呼ぶでしょう？」) and
 * passes the sentence that names the word as `name` (「これをワード順と呼びます。」). That
 * sentence gives the answer away, so it is shown only once the right word is picked
 * (or was learned before), never while the chips are offered.
 *
 * Must be rendered inside <LogProvider>.
 */
export interface TermPickerProps {
  /** Glossary id of the term to add, e.g. "T4-WORDORDER-01" (a file in content/glossary/). */
  termId: string;
  /**
   * Exactly 3 words, shown as chips in this order. One of them must be the
   * term's `word.ja`; the other two are plausible wrong answers.
   */
  choices: readonly [string, string, string];
  /** Unit that adds the term; stored as the event's unit_id. */
  unitId?: string;
  /**
   * The sentence that names the word, e.g. 「これをワード順と呼びます。」 (the unit's
   * 「> 名前:」 field). Shown and announced only after the right word is picked.
   */
  name?: string;
  /** Called once after the term_added event is recorded. `total` = learned terms now. */
  onAdded?: (info: { termId: string; mode: "chip" | "typed"; total: number }) => void;
  /**
   * Where the card flies to: a CSS selector. Default "[data-glossary-target]"
   * (put that attribute on the header glossary chip). Without a match the card
   * drops down and fades out.
   */
  flyTo?: string;
  /** Force the typing option on/off (default: shown only when `(pointer: fine)` matches). */
  allowTyping?: boolean;
}

const normalize = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function matches(entry: GlossaryEntry, typed: string): boolean {
  const t = normalize(typed);
  return t !== "" && (t === normalize(entry.word.ja) || t === normalize(entry.word.en));
}

const media = (q: string) => typeof matchMedia === "function" && matchMedia(q).matches;

function flyCard(card: HTMLElement, selector: string) {
  if (media("(prefers-reduced-motion: reduce)") || typeof card.animate !== "function") return;
  const a = card.getBoundingClientRect();
  const target = document.querySelector(selector)?.getBoundingClientRect();
  const dx = target ? target.left + target.width / 2 - (a.left + a.width / 2) : 0;
  const dy = target ? target.top + target.height / 2 - (a.top + a.height / 2) : a.height;
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("tp-ghost");
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px` });
  document.body.appendChild(ghost);
  const anim = ghost.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 0.95 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.1)`, opacity: 0 },
    ],
    { duration: 200, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
  );
  anim.onfinish = () => ghost.remove();
  anim.oncancel = () => ghost.remove();
}

export function TermPicker({ termId, choices, unitId, name, onAdded, flyTo, allowTyping }: TermPickerProps) {
  const log = useLog();
  const entry = findTerm(termId);
  const [done, setDone] = useState(() => learnedTermIds(log.all()).includes(termId));
  const [wrong, setWrong] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [announce, setAnnounce] = useState("");
  const [fine, setFine] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => setFine(allowTyping ?? media("(pointer: fine)")), [allowTyping]);

  if (!entry) {
    console.error(`TermPicker: unknown term id "${termId}"`);
    return null;
  }
  if (!choices.includes(entry.word.ja)) {
    console.error(`TermPicker: choices for "${termId}" do not include "${entry.word.ja}"`);
  }

  const add = (mode: "chip" | "typed") => {
    if (done) return;
    log.append({ type: "term_added", unit_id: unitId ?? null, payload: { term_id: termId, mode } });
    const total = learnedTermIds(log.all()).length;
    setDone(true);
    setWrong(null);
    setAnnounce(`${name ? `${name} ` : ""}用語集に1語追加。全部で ${total} 語`);
    if (cardRef.current) flyCard(cardRef.current, flyTo ?? "[data-glossary-target]");
    onAdded?.({ termId, mode, total });
  };

  const pick = (w: string) => {
    if (w === entry.word.ja) add("chip");
    else setWrong(w);
  };

  const submitTyped = (ev: Event) => {
    ev.preventDefault();
    if (matches(entry, typed)) add("typed");
    else setWrong(`typed:${typed}`);
  };

  return (
    <div class="tp">
      <div ref={cardRef} class={`tp-card${done ? " is-done" : ""}`}>
        {done ? (
          <>
            <span class="tp-added">
              <Icon name="check" />
              用語集に追加
            </span>
            {name && <p class="tp-name">{name}</p>}
            <p class="tp-word">
              <b>{entry.word.ja}</b> <span lang="en">{entry.word.en}</span>
            </p>
          </>
        ) : (
          <p class="tp-q">この説明に合う語を選んでください。</p>
        )}
        <p class="tp-def">{entry.definition}</p>
      </div>

      {!done && (
        <>
          <fieldset class="tp-chips">
            <legend class="vh">説明に合う語</legend>
            {choices.map((w) => (
              <button
                key={w}
                type="button"
                class={`gl-chip${wrong === w ? " is-wrong" : ""}`}
                aria-describedby={wrong === w ? "tp-hint" : undefined}
                onClick={() => pick(w)}
              >
                {w}
              </button>
            ))}
          </fieldset>
          {fine && !typing && (
            <button type="button" class="btn tp-type-btn" onClick={() => setTyping(true)}>
              キーボードで入力する
            </button>
          )}
          {fine && typing && (
            <form class="tp-type" onSubmit={submitTyped}>
              <label for={`tp-in-${termId}`}>語を入力してください</label>
              <div class="tp-type-row">
                <input
                  id={`tp-in-${termId}`}
                  type="text"
                  autoComplete="off"
                  value={typed}
                  onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
                />
                <button type="submit" class="btn solid">
                  決める
                </button>
              </div>
            </form>
          )}
          {wrong && (
            <p id="tp-hint" class="tp-hint">
              {wrong.startsWith("typed:")
                ? "まだ一致しません。もう一度入力するか、上の語から選んでください。"
                : "ちがいます。説明をもう一度読んで、選び直してください。"}
            </p>
          )}
        </>
      )}
      <p class="vh" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
