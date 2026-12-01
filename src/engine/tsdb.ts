/**
 * Units 7-1 and 7-2: values kept in a time-series database in the cloud.
 *
 * - 7-1: every read the gateway sends becomes one record with its time; a range query keeps the
 *   records whose time t is in [start, stop). The stop is left out, as InfluxDB's Flux range()
 *   does ("Results exclude rows with _time values that match the specified stop time"), so
 *   13:00〜14:00 and 14:00〜15:00 never share a record. A latest-value table keeps one entry per
 *   point and overwrites it on every read (facility-point-gateway's src/gateway/latest.py,
 *   LatestValues.record, keys its table by tag_name the same way).
 * - 7-2: a series is one combination of the values of the columns that tell series apart (tags /
 *   labels). Prometheus: "Every time series is uniquely identified by its metric name and optional
 *   key-value pairs called labels" and "The change of any label's value ... will create a new time
 *   series". InfluxDB: "a series key is a unique combination of measurement and tag set".
 *   seriesCount counts the distinct combinations of the chosen columns over the records.
 *
 * Times are minutes from the start of the day (0〜1439) unless stated; the screens add the date.
 */

export const DAY_MIN = 24 * 60;

function checkInterval(intervalMin: number): void {
  if (!Number.isInteger(intervalMin) || intervalMin <= 0 || DAY_MIN % intervalMin !== 0)
    throw new RangeError(`読む間隔 ${intervalMin} 分は、1日（1440分）を割り切れる正の整数にしてください`);
}

/** The minutes of the day at which a point read every `intervalMin` minutes from 00:00 is read. */
export function dayReadMinutes(intervalMin: number): number[] {
  checkInterval(intervalMin);
  const out: number[] = [];
  for (let m = 0; m < DAY_MIN; m += intervalMin) out.push(m);
  return out;
}

/** Records kept in one day for `points` points read every `intervalMin` minutes (one per read). */
export function dayRecords(points: number, intervalMin: number): number {
  if (!Number.isInteger(points) || points < 0) throw new RangeError(`点の数 ${points}`);
  return points * dayReadMinutes(intervalMin).length;
}

/** Whether a time is in the range [start, stop): the start is in, the stop is not. */
export function inRange(t: number, start: number, stop: number): boolean {
  return t >= start && t < stop;
}

/** The read minutes of one point that a range query [startMin, stopMin) returns. */
export function rangeMinutes(intervalMin: number, startMin: number, stopMin: number): number[] {
  if (!(startMin < stopMin))
    throw new RangeError(`範囲の始め ${startMin} は終わり ${stopMin} より前にしてください`);
  return dayReadMinutes(intervalMin).filter((m) => inRange(m, startMin, stopMin));
}

/** How many records a range query returns for `points` points read every `intervalMin` minutes. */
export function rangeCount(points: number, intervalMin: number, startMin: number, stopMin: number): number {
  return points * rangeMinutes(intervalMin, startMin, stopMin).length;
}

/**
 * The count a reader gets who takes 「13:00〜14:00」 with both ends in, [startMin, stopMin]: one
 * more than rangeCount when a read falls on the stop. Only the 予想's wrong option uses it.
 */
export function closedRangeCount(
  points: number,
  intervalMin: number,
  startMin: number,
  stopMin: number,
): number {
  if (!(startMin < stopMin))
    throw new RangeError(`範囲の始め ${startMin} は終わり ${stopMin} より前にしてください`);
  return points * dayReadMinutes(intervalMin).filter((m) => m >= startMin && m <= stopMin).length;
}

/**
 * The same query on a latest-value table: it holds one entry per point, the last read of the day,
 * so the range returns that entry only when the last read is inside it.
 */
export function latestTableCount(
  points: number,
  intervalMin: number,
  startMin: number,
  stopMin: number,
): number {
  const reads = dayReadMinutes(intervalMin);
  const last = reads[reads.length - 1] ?? 0;
  if (!(startMin < stopMin))
    throw new RangeError(`範囲の始め ${startMin} は終わり ${stopMin} より前にしてください`);
  return inRange(last, startMin, stopMin) ? points : 0;
}

/** "13:00" → 780. */
export function minuteOf(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new RangeError(`時刻 ${hhmm} は HH:MM で書いてください`);
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 24 || mi > 59 || (h === 24 && mi !== 0)) throw new RangeError(`時刻 ${hhmm}`);
  return h * 60 + mi;
}

/** 780 → "13:00". 1440 → "24:00". */
export function hhmm(minute: number): string {
  if (!Number.isInteger(minute) || minute < 0 || minute > DAY_MIN) throw new RangeError(`分 ${minute}`);
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/**
 * A made-up but steady 還気温度 for the screens (℃, one decimal): lowest before dawn, highest
 * in the afternoon. Only shown as sample values; no answer depends on it.
 */
export function sampleTemp(minute: number): number {
  const v = 23.5 + 1.2 * Math.sin((2 * Math.PI * (minute - 9 * 60)) / DAY_MIN);
  return Math.round(v * 10) / 10;
}

// ---------------------------------------------------------------- 7-2: series

export type DbRecord = Readonly<Record<string, string | number | boolean | null>>;

/** The series key of a record for the columns that tell series apart (in the given order). */
export function seriesKey(rec: DbRecord, tagKeys: readonly string[]): string {
  return tagKeys.map((k) => `${k}=${rec[k] === undefined ? "" : String(rec[k])}`).join(",");
}

/** The number of series: distinct combinations of the tag columns' values over the records. */
export function seriesCount(records: readonly DbRecord[], tagKeys: readonly string[]): number {
  return new Set(records.map((r) => seriesKey(r, tagKeys))).size;
}

export const SAMPLE_SITE = "site-a";
export const SAMPLE_GATEWAY = "GW-1";

/**
 * A day of json_v1-shaped records (the columns a cloud DB keeps) for the given points read every
 * `intervalMin` minutes: site_id, gateway_id, tag_name and unit stay the same for a point;
 * value, quality and measurement_id come with each read. measurement_id stands for the product's
 * UUIDv5 of gateway_id|tag_name|timestamp-second (src/gateway/model.py idempotency_key): the
 * same name always gives the same id, so its plain name counts the same distinct values.
 */
export function sampleDayRecords(
  points: readonly { tag_name: string; unit: string }[],
  intervalMin: number,
): DbRecord[] {
  const out: DbRecord[] = [];
  for (const m of dayReadMinutes(intervalMin))
    for (const p of points)
      out.push({
        site_id: SAMPLE_SITE,
        gateway_id: SAMPLE_GATEWAY,
        tag_name: p.tag_name,
        unit: p.unit,
        time: m,
        value: sampleTemp(m),
        quality: "good",
        measurement_id: `${SAMPLE_GATEWAY}|${p.tag_name}|${m}`,
      });
  return out;
}
