import { type GlossaryEntry, parseGlossaryEntry } from "./schema";

// Every glossary file is bundled at build time. Adding a term = adding one .json file.
const files = import.meta.glob("/content/glossary/*.json", { import: "default", eager: true }) as Record<
  string,
  unknown
>;

export const glossary: readonly GlossaryEntry[] = Object.entries(files)
  .map(([path, data]) => parseGlossaryEntry(path, data))
  .sort((a, b) => a.theme - b.theme || a.id.localeCompare(b.id));

const byId = new Map(glossary.map((e) => [e.id, e]));

export function findTerm(id: string): GlossaryEntry | undefined {
  return byId.get(id);
}
