import { isoWithOffset } from "./payload";

/**
 * Unit 5-3: the UTC offset at the end of a time (RFC 3339 §5.6: time-offset = "Z" /
 * ("+" / "-") hh:mm). An offset is "local time minus UTC" (§4.2), so UTC = local − offset:
 * 13:05:00+09:00 is 04:05:00Z. Writing Japan's 13:05 with Z says 13:05 UTC, which is
 * 22:05 in Japan: 9 hours later. A time without an offset is not an RFC 3339 date-time;
 * what instant it means depends on the reader.
 */

const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|z|[+-]\d{2}:\d{2})?$/;

interface Parts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  ms: number;
  /** Minutes; null when the text has no offset. */
  offset: number | null;
}

function parts(text: string): Parts {
  const m = RFC3339.exec(text);
  if (!m) throw new RangeError(`not a date-time: ${text}`);
  const [, y, mo, d, h, mi, s, frac, off] = m;
  let offset: number | null = null;
  if (off === "Z" || off === "z") offset = 0;
  else if (off) {
    const sign = off.startsWith("-") ? -1 : 1;
    offset = sign * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4, 6)));
  }
  return {
    y: Number(y),
    mo: Number(mo),
    d: Number(d),
    h: Number(h),
    mi: Number(mi),
    s: Number(s),
    ms: frac ? Math.round(Number(`0${frac}`) * 1000) : 0,
    offset,
  };
}

/** The offset written at the end, in minutes (Z is 0); null when there is none. */
export function offsetOf(text: string): number | null {
  return parts(text).offset;
}

/**
 * The instant (UTC ms) a time means. A time without an offset needs `assumeOffsetMin`
 * (how the reader takes it); without one it throws.
 */
export function instantOf(text: string, assumeOffsetMin?: number): number {
  const p = parts(text);
  const off = p.offset ?? assumeOffsetMin;
  if (off === undefined) throw new RangeError(`no UTC offset: ${text}`);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s, p.ms) - off * 60_000;
}

/** "HH:MM" of an instant on a clock `offsetMin` ahead of UTC (a graph shown in that time). */
export function clockAt(epochMs: number, offsetMin: number): string {
  return isoWithOffset(epochMs, offsetMin).slice(11, 16);
}

/** The same instant written in UTC with Z: 2026-11-30T04:05:00Z. */
export function utcZ(epochMs: number): string {
  return `${isoWithOffset(epochMs, 0).slice(0, 19)}Z`;
}

/** A shift in seconds as words: 「9時間あと」「9時間前」「ずれなし」. */
export function formatShift(seconds: number): string {
  if (!Number.isInteger(seconds)) throw new RangeError(`not whole seconds: ${seconds}`);
  if (seconds === 0) return "ずれなし";
  const a = Math.abs(seconds);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  const s = a % 60;
  const text = `${h ? `${h}時間` : ""}${m ? `${m}分` : ""}${s ? `${s}秒` : ""}`;
  return `${text}${seconds > 0 ? "あと" : "前"}`;
}

export type Placement =
  | { kind: "same" | "later" | "earlier"; shiftS: number; clock: string }
  | { kind: "depends"; asLocal: string; asUtc: string };

/**
 * Where a written time lands on a graph shown `displayOffsetMin` ahead of UTC, for a value
 * really read at `trueMs`. Without an offset it depends on the reader: taken as the graph's
 * local time, or as UTC.
 */
export function placeOnGraph(written: string, trueMs: number, displayOffsetMin: number): Placement {
  if (offsetOf(written) === null)
    return {
      kind: "depends",
      asLocal: clockAt(instantOf(written, displayOffsetMin), displayOffsetMin),
      asUtc: clockAt(instantOf(written, 0), displayOffsetMin),
    };
  const at = instantOf(written);
  const shiftS = Math.round((at - trueMs) / 1000);
  return {
    kind: shiftS === 0 ? "same" : shiftS > 0 ? "later" : "earlier",
    shiftS,
    clock: clockAt(at, displayOffsetMin),
  };
}
