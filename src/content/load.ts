import { parseUnit } from "./parse";
import type { Unit } from "./schema";

// Every unit file is bundled at build time. Adding a unit = adding one .md file.
const files = import.meta.glob("/content/units/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function order(id: string): number {
  if (id === "u0") return 0;
  const [t, u] = id.split("-").map(Number);
  return (t ?? 0) * 100 + (u ?? 0);
}

export const units: readonly Unit[] = Object.entries(files)
  .map(([path, src]) => parseUnit(path, src))
  .sort((a, b) => order(a.id) - order(b.id));

export function findUnit(id: string): Unit | undefined {
  return units.find((u) => u.id === id);
}
