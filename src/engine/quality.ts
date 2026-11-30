/**
 * Unit 5-1 「値・品質・時刻の3点セット」: what the gateway sends for one read when the
 * reading fails, with and without a quality.
 *
 * - The qualities are those of facility-point-gateway's json_v1 body
 *   (docs/contract/json_v1.schema.json): good, uncertain, bad, comm_error. When the read
 *   failed, `value` is null.
 * - An OPC UA server that cannot use the value answers with a Bad StatusCode, and then the
 *   value is null (OPC 10000-4 v1.05.07 §7.11.1, §7.38). The gateway maps that to `bad`.
 * - No answer at all (the line is cut) is `comm_error`.
 * - "fill" is the design the unit warns about: put the previous value in and send no quality.
 */
export const QUALITIES = ["good", "uncertain", "bad", "comm_error"] as const;
export type Quality = (typeof QUALITIES)[number];

/** Where the fault is: none, the sensor wire (区間A) or the line to the gateway (区間B). */
export const FAULTS = ["none", "sensor", "comm"] as const;
export type Fault = (typeof FAULTS)[number];

/** fill: previous value, no quality. quality: value (null when unreadable) plus its quality. */
export const SEND_MODES = ["fill", "quality"] as const;
export type SendMode = (typeof SEND_MODES)[number];

/** One read: the value and the server's status class, or no answer (status null). */
export interface ReadResult {
  value: number | null;
  status: "good" | "bad" | null;
}

/** One item as sent: `quality` is absent in the fill design. */
export interface SentItem {
  value: number | null;
  quality?: Quality;
}

/** What one read returns for the true value under a fault. */
export function readPoint(trueValue: number, fault: Fault): ReadResult {
  if (fault === "comm") return { value: null, status: null };
  if (fault === "sensor") return { value: null, status: "bad" };
  return { value: trueValue, status: "good" };
}

/** The quality the gateway gives a read: no answer → comm_error; Bad → bad; else good. */
export function qualityOf(r: ReadResult): Quality {
  if (r.status === null) return "comm_error";
  return r.status === "bad" ? "bad" : "good";
}

/** The item sent for one read; `last` is the last value sent before it (fill uses it). */
export function sendItem(r: ReadResult, last: number | null, mode: SendMode): SentItem {
  if (mode === "quality") return { value: r.value, quality: qualityOf(r) };
  return { value: r.value ?? last };
}

/**
 * The items sent for a run of reads: `values` are the true values, one per read; reads
 * from index `faultFrom` on happen under `fault`.
 */
export function sendSeries(
  values: readonly number[],
  faultFrom: number,
  fault: Fault,
  mode: SendMode,
): SentItem[] {
  if (!values.every((v) => Number.isFinite(v))) throw new RangeError("values must be numbers");
  if (!Number.isInteger(faultFrom) || faultFrom < 0) throw new RangeError(`not an index: ${faultFrom}`);
  const out: SentItem[] = [];
  let last: number | null = null;
  values.forEach((v, i) => {
    const item = sendItem(readPoint(v, i >= faultFrom ? fault : "none"), last, mode);
    if (item.value !== null) last = item.value;
    out.push(item);
  });
  return out;
}

/** Items that look like an ordinary reading in the cloud but are not one (a filled value). */
export function hiddenFailures(values: readonly number[], faultFrom: number, fault: Fault, mode: SendMode) {
  if (fault === "none") return 0;
  const sent = sendSeries(values, faultFrom, fault, mode);
  return sent.filter((s, i) => i >= faultFrom && s.value !== null && s.quality === undefined).length;
}

/** "value=23.6, quality=なし" — one item as the learner reads it. */
export function sentText(item: SentItem): string {
  return `value=${item.value === null ? "null" : item.value}, quality=${item.quality ?? "なし"}`;
}
