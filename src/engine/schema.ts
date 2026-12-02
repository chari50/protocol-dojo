/**
 * Unit 6-5: the version of the sent item's shape. facility-point-gateway's json_v1 puts a
 * `schema_version` "<major>.<minor>" on every item (json_v1.py SCHEMA_VERSION "1.1"), and ADR 0012
 * sets the rules: adding an optional field is additive and bumps the minor; removing or renaming
 * a field, or changing a field's type or meaning, is breaking and needs a new major. Receivers
 * must ignore fields they do not know, and key compatibility on the major
 * (docs/contract/json_v1.schema.json).
 *
 * The receiver of this unit follows those rules: it was built for one major, skips fields it
 * does not know, reads `value` (and `tag_name`) by name, and moves an item whose major differs
 * to a hold box without reading it.
 */

export const SCHEMA_CHANGES = ["add", "meaning", "rename"] as const;
/** add: a new optional field. meaning: same name, other meaning (×10 integer). rename: new name. */
export type SchemaChange = (typeof SCHEMA_CHANGES)[number];

export const BUMPS = ["keep", "minor", "major"] as const;
export type Bump = (typeof BUMPS)[number];

export interface Version {
  major: number;
  minor: number;
}

export function parseVersion(v: string): Version {
  const m = /^(\d+)\.(\d+)$/.exec(v);
  if (!m) throw new RangeError(`版は「1.1」の形で書いてください: ${v}`);
  return { major: Number(m[1]), minor: Number(m[2]) };
}

/** The version after a bump: minor adds 1 to the right number, major adds 1 to the left and sets the right to 0. */
export function bumpVersion(v: string, bump: Bump): string {
  const { major, minor } = parseVersion(v);
  if (bump === "keep") return `${major}.${minor}`;
  if (bump === "minor") return `${major}.${minor + 1}`;
  return `${major + 1}.0`;
}

/** The bump ADR 0012 asks for: additive → minor, anything a receiver could break on → major. */
export function neededBump(change: SchemaChange): Bump {
  return change === "add" ? "minor" : "major";
}

export const OUTCOMES = ["read", "misread", "missing", "held"] as const;
/**
 * read: the value is drawn as before. misread: drawn, but with the old meaning (a wrong number).
 * missing: the field the receiver needs is not found. held: moved to the hold box unread.
 */
export type Outcome = (typeof OUTCOMES)[number];

/** What a receiver built for `receiverMajor` does with an item of `version` carrying `change`. */
export function receive(receiverMajor: number, version: string, change: SchemaChange): Outcome {
  if (parseVersion(version).major !== receiverMajor) return "held";
  if (change === "add") return "read";
  if (change === "meaning") return "misread";
  return "missing";
}

/** The number a receiver draws when it reads a ×`factor` integer as the plain value. */
export function misreadValue(value: number, factor: number): number {
  return Math.round(value * factor * 1e6) / 1e6;
}
