// Colours are defined once, in src/ui/theme/tokens.css. Every other style uses var(--token).
// This fails the build if a colour literal appears anywhere else under src/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("../src/", import.meta.url).pathname;
const ALLOWED = new Set(["ui/theme/tokens.css"]);
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/;
const SCAN = /\.(css|tsx?)$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (SCAN.test(name) && !name.endsWith(".test.ts")) yield p;
  }
}

const hits = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file);
  if (ALLOWED.has(rel)) continue;
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      const m = COLOUR.exec(line);
      // shadows may use rgba() with black/white only for depth; keep those in tokens too.
      if (m) hits.push(`src/${rel}:${i + 1}: ${m[0]}`);
    });
}
if (hits.length) {
  console.error(`色は src/ui/theme/tokens.css のトークンで指定してください:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log("check-no-hex: ok");
