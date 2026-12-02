import { h, render, type VNode } from "preact";
import { createLogStore } from "../../../../core/log";
import { LogProvider } from "../../../shell/log-context";

/**
 * The text a rendered card shows, one line per block element, for `npm run sheet` (the
 * AfterTerm card of a drill unit). The card is rendered with Preact into `doc` (a jsdom
 * document in the sheet script and the tests) inside an empty learning log, so cards that
 * use hooks work too. Icons (svg) are left out. Not used by the app.
 *
 * The text is read right after the first render: useEffect callbacks have not run yet, so a
 * card that fills itself in an effect (a fetch, a timer, a subscription update) is read in its
 * first state.
 */
const BLOCK = new Set([
  "P",
  "LI",
  "DIV",
  "DT",
  "DD",
  "H2",
  "H3",
  "H4",
  "FIGCAPTION",
  "TR",
  "TD",
  "TH",
  "PRE",
  "BUTTON",
  "SECTION",
]);

export function blockLines(root: Node): string[] {
  const out = [""];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      out[out.length - 1] += n.textContent ?? "";
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    if (el.tagName.toLowerCase() === "svg") return;
    const block = BLOCK.has(el.tagName.toUpperCase());
    if (block) out.push("");
    for (const c of Array.from(el.childNodes)) walk(c);
    if (block) out.push("");
  };
  walk(root);
  return out.map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l !== "");
}

export function renderedLines(node: VNode, doc: Document): string[] {
  const box = doc.createElement("div");
  doc.body.append(box);
  const data = new Map<string, string>();
  const store = createLogStore({
    storage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) },
    timeZone: () => "Asia/Tokyo",
  });
  try {
    render(h(LogProvider, { store, children: node }), box);
    return blockLines(box);
  } finally {
    render(null, box);
    box.remove();
  }
}
