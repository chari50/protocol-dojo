import { MASTERY_MARKS, type Mastery } from "../../core/progress/review";

type Shown = Exclude<Mastery, "none">;

/** ○ ◐ ● drawn as SVG (the text glyphs vary too much between fonts). Decorative. */
function Glyph({ m }: { m: Shown }) {
  return (
    <svg class="sym" viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill={m === "transferred" ? "currentColor" : "none"}
        stroke="currentColor"
        stroke-width="1.5"
      />
      {m === "recalled" ? <path d="M8 1.75a6.25 6.25 0 0 0 0 12.5z" fill="currentColor" /> : null}
    </svg>
  );
}

/** ○◐● with its words (never the symbol alone). Renders nothing for an untouched unit. */
export function MasteryMark({ m }: { m: Mastery }) {
  if (m === "none") return null;
  return (
    <span class={`mastery is-${m}`} data-mastery={m}>
      <Glyph m={m} />
      <span class="vh">習熟：</span>
      {MASTERY_MARKS[m].label}
    </span>
  );
}

/** The three marks and what they mean. */
export function MasteryLegend() {
  return (
    <p class="mastery-legend">
      <span>習熟の印</span>
      {(Object.keys(MASTERY_MARKS) as Shown[]).map((k) => (
        <span key={k} class="item">
          <Glyph m={k} />
          {MASTERY_MARKS[k].label}
        </span>
      ))}
    </p>
  );
}
