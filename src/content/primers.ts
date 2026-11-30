import { type Concept, type Primer, parsePrimer } from "./concepts";

// Every primer file is bundled at build time (content/concept-primers/<concept id>.md).
const files = import.meta.glob("/content/concept-primers/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const cache = new Map<string, Primer>();

/** The primer (picture and note) a concept names in `primer`, if the file exists. */
export function primerOf(c: Pick<Concept, "primer">): Primer | undefined {
  if (!c.primer) return undefined;
  const hit = cache.get(c.primer);
  if (hit) return hit;
  const src = files[`/content/${c.primer}`];
  if (src === undefined) return undefined;
  const p = parsePrimer(src);
  cache.set(c.primer, p);
  return p;
}
