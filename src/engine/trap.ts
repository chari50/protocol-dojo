import { mulberry32 } from "./rng";

/**
 * SNMP Trap: the device sends one UDP datagram when its state changes. The receiver
 * sends nothing back, so a datagram lost on the way is never resent and the receiver
 * cannot tell. A periodic GET (polling) reads the state itself and reveals the gap.
 *
 * Losses come from a seed and a loss rate, or are given by index (for hand checks).
 */
export interface TrapEvent {
  /** When the device enters `state` and sends its trap, s. */
  t: number;
  state: string;
}

export type TrapLoss = { seed: number; rate: number } | { lost: readonly number[] };

export interface TrapInput {
  /** The state before the first event. */
  initial: string;
  /** In time order. */
  events: readonly TrapEvent[];
  /** Length of the record, s. */
  duration: number;
  loss: TrapLoss;
  /** Seconds between periodic GETs of the state; 0 = no GET. GETs run at k * interval, k ≥ 1. */
  getInterval: number;
}

export interface SentTrap extends TrapEvent {
  lost: boolean;
}

export interface TrapNotice {
  /** Index of the lost trap in `events`. */
  index: number;
  sentAt: number;
  /** The first GET that read the state the lost trap announced, or null (never noticed). */
  noticedAt: number | null;
  /** noticedAt - sentAt, or null. */
  delay: number | null;
}

export interface TrapResult {
  sent: SentTrap[];
  /** Periodic GETs and the state each one read. */
  gets: { t: number; state: string }[];
  lostCount: number;
  /** One entry per lost trap. */
  notices: TrapNotice[];
}

/** Which of `count` traps are lost. With a seed: trap i is lost when the i-th draw < rate. */
export function lostTraps(count: number, loss: TrapLoss): boolean[] {
  if ("lost" in loss) return Array.from({ length: count }, (_, i) => loss.lost.includes(i));
  const rnd = mulberry32(loss.seed);
  return Array.from({ length: count }, () => rnd() < loss.rate);
}

/** The device's real state at time t. */
export function stateAt(input: Pick<TrapInput, "initial" | "events">, t: number): string {
  let s = input.initial;
  for (const e of input.events) if (e.t <= t) s = e.state;
  return s;
}

export function getTimes(duration: number, interval: number): number[] {
  if (!(interval > 0)) return [];
  const out: number[] = [];
  for (let t = interval; t < duration; t += interval) out.push(t);
  return out;
}

export function trap(input: TrapInput): TrapResult {
  const lost = lostTraps(input.events.length, input.loss);
  const sent = input.events.map((e, i) => ({ ...e, lost: lost[i] === true }));
  const gets = getTimes(input.duration, input.getInterval).map((t) => ({ t, state: stateAt(input, t) }));
  const notices: TrapNotice[] = [];
  sent.forEach((e, i) => {
    if (!e.lost) return;
    // The announced state lasts until the next event (or the end of the record).
    const until = input.events[i + 1]?.t ?? input.duration;
    const g = gets.find((x) => x.t >= e.t && x.t < until);
    const noticedAt = g ? g.t : null;
    notices.push({ index: i, sentAt: e.t, noticedAt, delay: noticedAt === null ? null : noticedAt - e.t });
  });
  return { sent, gets, lostCount: notices.length, notices };
}

/** What the receiver believes at time t: the latest trap that arrived or GET it made (or the initial state). */
export function knownStateAt(initial: string, r: TrapResult, t: number): string {
  const heard = [
    ...r.sent.filter((s) => !s.lost && s.t <= t).map((s) => ({ t: s.t, state: s.state })),
    ...r.gets.filter((g) => g.t <= t),
  ].sort((a, b) => a.t - b.t);
  return heard.at(-1)?.state ?? initial;
}

/** GETs per hour for one device at this interval (0 = none). */
export function getsPerHour(interval: number): number {
  return interval > 0 ? Math.round(3600 / interval) : 0;
}
