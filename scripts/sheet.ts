// npm run sheet -- <unit ids...> [-o file.md]
// Writes an answer-free question sheet (Markdown) of the given units (src/content/sheet.ts).
// {placeholders} get the first version's values, read from the unit's view through Vite,
// so the numbers are the ones the app shows. A view with `sheetTouch` adds what its 触る
// screen says (L-107); one with `sheetAfterTerm` adds the card shown after the term. The unit's
// `requires` are listed as the 「使う言葉」 row at its entrance, each as its 前提カード reads
// (primerSheetLine: name, short text, picture, note and the card's 「この言葉を教える単元」 line).
// Without -o, the sheet goes to stdout.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { createServer } from "vite";
import { findConcept, type Primer, teachingUnit, unitRank } from "../src/content/concepts";
import { parseUnit } from "../src/content/parse";
import { primerSheetLine, questionSheet } from "../src/content/sheet";
import type { getUnitView as GetUnitView } from "../src/ui/unit/registry";
import type { renderedLines as RenderedLines } from "../src/ui/unit/views/drill/vnode-text";

const root = new URL("..", import.meta.url).pathname;
const args = process.argv.slice(2);
const o = args.indexOf("-o");
const out = o >= 0 ? args[o + 1] : undefined;
const ids = o < 0 ? args : args.filter((_, i) => i !== o && i !== o + 1);
if (ids.length === 0) {
  console.error("使い方: npm run sheet -- 2-2 1-9 [-o sheet.md]");
  process.exit(1);
}

const dir = join(root, "content/units");
const units = readdirSync(dir)
  .filter((n) => n.endsWith(".md"))
  .map((n) => {
    const p = join(dir, n);
    return parseUnit(relative(root, p), readFileSync(p, "utf8"));
  });

const missing = ids.filter((id) => !units.some((u) => u.id === id));
if (missing.length) {
  console.error(`単元が見つかりません: ${missing.join("・")}`);
  process.exit(1);
}

// The views import CSS and JSX; Vite loads them as the app does.
const vite = await createServer({
  root,
  logLevel: "error",
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  await vite.ssrLoadModule("/src/ui/unit/views/index.ts");
  const { getUnitView } = (await vite.ssrLoadModule("/src/ui/unit/registry.ts")) as {
    getUnitView: typeof GetUnitView;
  };
  // The AfterTerm card is rendered into a jsdom document and read as text.
  // jsdom has no type declarations here; only its window is used.
  const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
    JSDOM: new (html: string) => { window: Window & typeof globalThis };
  };
  const dom = new JSDOM("<!doctype html><body></body>");
  Object.assign(globalThis, { window: dom.window, document: dom.window.document });
  const { primerOf } = (await vite.ssrLoadModule("/src/content/primers.ts")) as {
    primerOf: (c: { primer?: string }) => Primer | undefined;
  };
  const { renderedLines } = (await vite.ssrLoadModule("/src/ui/unit/views/drill/vnode-text.ts")) as {
    renderedLines: typeof RenderedLines;
  };
  const sheets = ids.map((id) => {
    const unit = units.find((u) => u.id === id);
    if (!unit) throw new Error(id);
    const view = getUnitView(unit.sim);
    const vars = view?.vars?.(unit, []) ?? {};
    return questionSheet(
      unit,
      vars,
      view?.sheetTouch?.(unit, []) ?? "",
      {
        predict: view?.sheetStage?.(unit, [], "predict") ?? "",
        check: view?.sheetStage?.(unit, [], "check") ?? "",
      },
      (() => {
        const card = view?.sheetAfterTerm?.(unit, []);
        return card ? renderedLines(card, dom.window.document) : [];
      })(),
      (unit.requires ?? []).flatMap((cid) => {
        const c = findConcept(cid);
        if (!c) return [];
        // The same where-line as PrimerCard.
        const t = teachingUnit(cid, units);
        const where =
          t && t.id !== unit.id && unitRank(t.id) < unitRank(unit.id)
            ? `この言葉を教える単元: ${t.id} ${t.title}`
            : undefined;
        return [primerSheetLine(c, primerOf(c), where)];
      }),
    );
  });
  const text = sheets.join("\n---\n\n");
  if (out) {
    writeFileSync(out, text);
    console.error(`sheet: ${ids.length} 単元を ${out} に書きました。`);
  } else process.stdout.write(text);
} finally {
  await vite.close();
}
