/**
 * Unit 7-7: finding points of one kind across buildings. A point's name is chosen per building,
 * so a search by the letters of a name finds only the buildings that happen to use them. A
 * search by markers (Project Haystack: tags without a value, e.g. "return air temp sensor") picks
 * every point that carries all the markers asked for, whatever its name. Markers are only as
 * right as whoever wrote them: nothing here checks them against the point.
 */

export interface TaggedPoint {
  /** Building, e.g. "A館". */
  site: string;
  /** The point's name as the building wrote it. */
  name: string;
  /** Markers written for the point (empty when none). */
  markers: readonly string[];
}

/** Markers from a space-separated string, duplicates dropped, order kept. */
export function parseMarkers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.split(/\s+/)) if (m !== "" && !out.includes(m)) out.push(m);
  return out;
}

/** Points that carry every marker of `query` (an empty query picks nothing). */
export function findByMarkers(points: readonly TaggedPoint[], query: readonly string[]): TaggedPoint[] {
  if (query.length === 0) return [];
  return points.filter((p) => query.every((q) => p.markers.includes(q)));
}

/** Points whose name contains `text` (letters as written; an empty text picks nothing). */
export function findByName(points: readonly TaggedPoint[], text: string): TaggedPoint[] {
  if (text === "") return [];
  return points.filter((p) => p.name.includes(text));
}
