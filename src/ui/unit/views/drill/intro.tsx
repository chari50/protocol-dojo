import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { IntroPage } from "../../../../content";

/**
 * The 「前提」 pages a unit may put before its 問い (`## 前提 見出し` in the md). They teach
 * what the question needs, so the learner can predict with a reason instead of guessing.
 *
 * Body syntax (kept small on purpose):
 *   - blank-line separated paragraphs; ==word== highlights, **word** is bold
 *   - 「- 」 lists
 *   - 「| a | b |」 tables: the first row is the header; a 「|---|」 row is skipped
 *   - 「> 見出し: 本文」 a note box
 */
export type IntroBlock =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "note"; label: string; text: string };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

export function parseIntro(body: string): IntroBlock[] {
  const out: IntroBlock[] = [];
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    const text = chunk.trim();
    if (!text || text.startsWith("<!--")) continue;
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    if (lines.every((l) => l.startsWith("|"))) {
      const rows = lines.filter((l) => !/^\|[\s|:-]+\|$/.test(l)).map(cells);
      out.push({ kind: "table", head: rows[0] ?? [], rows: rows.slice(1) });
    } else if (lines.every((l) => l.startsWith("- "))) {
      out.push({ kind: "list", items: lines.map((l) => l.slice(2).trim()) });
    } else if (lines.every((l) => l.startsWith(">"))) {
      const body = lines.map((l) => l.replace(/^>\s?/, "")).join("");
      const m = /^([^:：]+)[:：]\s*(.+)$/.exec(body);
      out.push({ kind: "note", label: m?.[1]?.trim() ?? "", text: m?.[2]?.trim() ?? body });
    } else {
      out.push({ kind: "p", text: lines.join("") });
    }
  }
  return out;
}

/** ==mark== and **bold** inside one line of text. */
export function Inline({ text }: { text: string }): ComponentChildren {
  const parts = text.split(/(==[^=]+==|\*\*[^*]+\*\*)/g).filter((x) => x !== "");
  return (
    <>
      {parts.map((part, k) =>
        part.startsWith("==") && part.endsWith("==") ? (
          <mark key={k}>{part.slice(2, -2)}</mark>
        ) : part.startsWith("**") && part.endsWith("**") ? (
          <b key={k}>{part.slice(2, -2)}</b>
        ) : (
          <span key={k}>{part}</span>
        ),
      )}
    </>
  );
}

export function IntroBody({ page }: { page: IntroPage }) {
  const blocks = parseIntro(page.body);
  return (
    <div class="dr-intro">
      {page.title && <h2 class="dr-intro-h">{page.title}</h2>}
      {blocks.map((b, i) => {
        if (b.kind === "p")
          return (
            <p key={i}>
              <Inline text={b.text} />
            </p>
          );
        if (b.kind === "list")
          return (
            <ul key={i}>
              {b.items.map((it) => (
                <li key={it}>
                  <Inline text={it} />
                </li>
              ))}
            </ul>
          );
        if (b.kind === "note")
          return (
            <div key={i} class="dr-intro-note">
              {b.label && <b>{b.label}</b>}
              <p>
                <Inline text={b.text} />
              </p>
            </div>
          );
        return (
          <div key={i} class="dr-intro-tablewrap">
            <table class="dr-intro-table">
              <thead>
                <tr>
                  {b.head.map((h) => (
                    <th key={h} scope="col">
                      <Inline text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci}>
                        <Inline text={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Which 前提 page each unit is on. Kept in memory only (not in the log: the pages are
 * reading, nothing to compute from). Shared by the Stage and the drawer of the same unit.
 */
const pages = new Map<string, number>();
const listeners = new Set<() => void>();

export function setIntroPage(unitId: string, page: number): void {
  pages.set(unitId, page);
  for (const l of listeners) l();
}

/** The 前提 page shown for the unit (0 = the first); `count` when the 問い is shown. */
export function useIntroPage(unitId: string, count: number, answered: boolean): number {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (answered || count === 0) return count;
  return Math.min(pages.get(unitId) ?? 0, count);
}
