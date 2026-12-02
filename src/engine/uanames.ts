/**
 * OPC UA names (unit 3-7). A Node has a NodeId (namespace index + identifier), a BrowseName
 * (namespace + name) and a DisplayName (a localised text). Only the NodeId identifies a Node
 * unambiguously (OPC 10000-3 v1.05.06 §5.2.2・§5.2.4・§5.2.5). The namespace index is the
 * position of the namespace URI in the server's namespace table, and a server may change it
 * with future sessions; the URI and the identifier stay (§5.2.2).
 */

export interface UaNode {
  /** NodeId string form (OPC 10000-6 v1.05.07 §5.1.12), e.g. "ns=2;s=AHU-1.RA-T". */
  nodeId: string;
  /** BrowseName as "<namespace index>:<name>", e.g. "2:RA-T". */
  browseName: string;
  /** DisplayName per locale. */
  displayName: Readonly<Record<UaLocale, string>>;
  children?: readonly UaNode[];
}

export type UaLocale = "ja" | "en";

/** Index of `uri` in a namespace table (0 is the first entry). Throws when it is absent. */
export function namespaceIndex(table: readonly string[], uri: string): number {
  const i = table.indexOf(uri);
  if (i < 0) throw new RangeError(`namespace ${uri} is not in the table`);
  return i;
}

/**
 * The namespace index of the same namespace after the table changed: the index follows the
 * URI, not the old number.
 */
export function indexAfterChange(
  before: readonly string[],
  after: readonly string[],
  oldIndex: number,
): number {
  const uri = before[oldIndex];
  if (uri === undefined) throw new RangeError(`no namespace at index ${oldIndex}`);
  return namespaceIndex(after, uri);
}

/**
 * What facility-point-gateway's points.csv accepts in `node_id`
 * (src/gateway/config/models.py `_OPCUA_NODE_ID_RE`): an optional "ns=<n>;" and an
 * identifier i=, s=, g= or b=. The "nsu=" form and plain names are refused at load time.
 */
const PRODUCT_NODE_ID = /^(?:ns=\d+;)?(?:i=\d+|s=.+|g=[0-9a-fA-F-]{36}|b=.+)$/;
export const productAcceptsNodeId = (text: string): boolean => PRODUCT_NODE_ID.test(text);

const PARTS = /^(?:ns=(\d+);)?(?:i=(\d+)|s=(.+))$/;

/** Canonical spelling for comparing (ns=0 omitted, no leading zeros), or null if not i=/s=. */
export function canonicalNodeId(text: string): string | null {
  const m = PARTS.exec(text);
  if (!m) return null;
  const ns = m[1] === undefined ? 0 : Number(m[1]);
  const id = m[2] !== undefined ? `i=${Number(m[2])}` : `s=${m[3]}`;
  return ns === 0 ? id : `ns=${ns};${id}`;
}

/** Every node of a tree, parents first. */
export function walkNodes(root: UaNode): UaNode[] {
  return [root, ...(root.children ?? []).flatMap(walkNodes)];
}

/** Nodes whose DisplayName in `locale` is `name`. */
export const nodesByDisplayName = (root: UaNode, name: string, locale: UaLocale): UaNode[] =>
  walkNodes(root).filter((n) => n.displayName[locale] === name);

/** Nodes whose BrowseName is `browseName`. */
export const nodesByBrowseName = (root: UaNode, browseName: string): UaNode[] =>
  walkNodes(root).filter((n) => n.browseName === browseName);

/** The node a NodeId string points at, or null (the server would answer Bad). */
export function nodeById(root: UaNode, text: string): UaNode | null {
  const want = canonicalNodeId(text);
  if (want === null) return null;
  return walkNodes(root).find((n) => canonicalNodeId(n.nodeId) === want) ?? null;
}
