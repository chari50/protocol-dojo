// npm run check:content — checks every unit in content/units/ (src/content/checks.ts).
// Prints failures and warnings in Japanese. Exits 1 if any unit has a failure.
// Usage: tsx scripts/check-content.ts [dir]   (dir defaults to content/units)
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { checkUnits } from "../src/content/checks";

const root = new URL("..", import.meta.url).pathname;
const dir = process.argv[2] ?? join(root, "content/units");
const files = readdirSync(dir)
  .filter((n) => n.endsWith(".md"))
  .map((n) => {
    const p = join(dir, n);
    return { path: relative(root, p), source: readFileSync(p, "utf8") };
  });

// Concepts (content/concepts.json) and the primer files they name.
const conceptsPath = join(root, "content/concepts.json");
const primerDir = join(root, "content/concept-primers");
const concepts: unknown = JSON.parse(readFileSync(conceptsPath, "utf8"));
const primers = new Set(
  readdirSync(primerDir)
    .filter((n) => n.endsWith(".md"))
    .map((n) => `concept-primers/${n}`),
);

const primerTexts = new Map([...primers].map((p) => [p, readFileSync(join(root, "content", p), "utf8")]));
const results = checkUnits(files, { concepts, primers, primerTexts });
let failures = 0;
let warnings = 0;
for (const r of results) {
  if (!r.failures.length && !r.warnings.length) continue;
  console.log(`\n${r.path}${r.id ? `（${r.id}）` : ""}`);
  for (const f of r.failures) console.log(`  ✗ 不合格: ${f}`);
  for (const w of r.warnings) console.log(`  △ 注意: ${w}`);
  failures += r.failures.length;
  warnings += r.warnings.length;
}
console.log(
  `\ncheck-content: ${files.length} 単元と概念の一覧を確かめました。不合格 ${failures} 件、注意 ${warnings} 件です。`,
);
if (failures) {
  console.error("不合格の項目を直してから公開してください。");
  process.exit(1);
}
