/**
 * The smallest record sent to the cloud for one value (unit 1-8):
 * { point_id, value, unit, gateway_ts }. `gateway_ts` is when the gateway read the value,
 * written as ISO 8601 / RFC 3339 with the local offset (never the time the cloud
 * received it). The name says which of the three times it is (5-2 splits them).
 */
export const PAYLOAD_FIELDS = ["point_id", "value", "unit", "gateway_ts"] as const;
export type PayloadField = (typeof PAYLOAD_FIELDS)[number];

export interface PointPayload {
  point_id: string;
  value: number;
  unit: string;
  gateway_ts: string;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** RFC 3339 date-time with offset, to the second: 2026-11-30T13:05:00+09:00. */
export function isoWithOffset(epochMs: number, offsetMinutes: number): string {
  if (!Number.isFinite(epochMs)) throw new RangeError(`not a time: ${epochMs}`);
  if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > 14 * 60)
    throw new RangeError(`not a UTC offset: ${offsetMinutes}`);
  const d = new Date(Math.floor(epochMs / 1000) * 1000 + offsetMinutes * 60_000);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const off = Math.abs(offsetMinutes);
  return (
    `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(off / 60))}:${pad(off % 60)}`
  );
}

/** Local wall-clock "HH:MM" of the same instant (what the learner reads on screen). */
export function localClock(epochMs: number, offsetMinutes: number): string {
  return isoWithOffset(epochMs, offsetMinutes).slice(11, 16);
}

/**
 * The payload with only the given fields, in the fixed order, as pretty JSON.
 * Fields not listed are left out (to show what the receiver is missing).
 */
export function payloadJson(p: PointPayload, fields: readonly PayloadField[] = PAYLOAD_FIELDS): string {
  const out: Record<string, unknown> = {};
  for (const f of PAYLOAD_FIELDS) if (fields.includes(f)) out[f] = p[f];
  return JSON.stringify(out, null, 2);
}

/** Fields of PAYLOAD_FIELDS not present in `fields`. */
export function missingFields(fields: readonly PayloadField[]): PayloadField[] {
  return PAYLOAD_FIELDS.filter((f) => !fields.includes(f));
}

/**
 * One item of the json_v1 body facility-point-gateway sends, cut to the fields 1-8 shows
 * (the real item also carries schema_version, source, measurement_id, site_id and the
 * protocol's own address). The product calls the point `tag_name` and the time
 * `timestamp`; the values are the same as in the learner's payload.
 */
export function productItemJson(p: PointPayload, quality = "good"): string {
  return JSON.stringify(
    { tag_name: p.point_id, timestamp: p.gateway_ts, value: p.value, unit: p.unit, quality },
    null,
    2,
  );
}
