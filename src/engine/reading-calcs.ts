import { covNotify, covSends, covSignal } from "./cov";
import type { Reading } from "./polling";
import { polling, questionInterval, readsPerHour } from "./polling";
import { lostTraps, type TrapEvent, type TrapLoss, trap } from "./trap";

/**
 * CALCS adapters for theme 2 (読み方): polling, COV and Trap. Inputs are plain
 * YAML / JSON objects, so every field is checked before it reaches the engine.
 */
type Input = Record<string, unknown>;

function num(o: Input, k: string): number {
  const v = o[k];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${k} must be a number`);
  return v;
}
function obj(o: Input, k: string): Input {
  const v = o[k];
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new TypeError(`${k} must be an object`);
  return v as Input;
}
function str(o: Input, k: string): string {
  const v = o[k];
  if (typeof v !== "string") throw new TypeError(`${k} must be a string`);
  return v;
}
function numbers(o: Input, k: string): number[] {
  const v = o[k];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number" && Number.isFinite(x)))
    throw new TypeError(`${k} must be a list of numbers`);
  return v as number[];
}
function list(o: Input, k: string): Input[] {
  const v = o[k];
  if (!Array.isArray(v)) throw new TypeError(`${k} must be a list`);
  return v.map((x, i) => {
    if (!x || typeof x !== "object") throw new TypeError(`${k}[${i}] must be an object`);
    return x as Input;
  });
}

function pollingInput(i: Input) {
  const s = obj(i, "signal");
  const p = obj(s, "peak");
  return {
    signal: {
      seed: num(s, "seed"),
      duration: num(s, "duration"),
      base: num(s, "base"),
      wobble: num(s, "wobble"),
      peak: { start: num(p, "start"), length: num(p, "length"), rise: num(p, "rise") },
    },
    interval: num(i, "interval"),
    firstRead: num(i, "firstRead"),
  };
}

/** `truth: [{t, v}]` as given, or `signal: {seed, duration, tick, base, jump?}`. */
function covTruth(i: Input): Reading[] {
  if (Array.isArray(i.truth)) return list(i, "truth").map((r) => ({ t: num(r, "t"), v: num(r, "v") }));
  const s = obj(i, "signal");
  const j = s.jump === undefined ? undefined : obj(s, "jump");
  return covSignal({
    seed: num(s, "seed"),
    duration: num(s, "duration"),
    tick: num(s, "tick"),
    base: num(s, "base"),
    jump: j ? { at: num(j, "at"), delta: num(j, "delta") } : undefined,
  });
}

function trapLoss(i: Input): TrapLoss {
  const l = obj(i, "loss");
  if (Array.isArray(l.lost)) {
    return {
      lost: l.lost.map((x) => {
        if (typeof x !== "number") throw new TypeError("loss.lost must be numbers");
        return x;
      }),
    };
  }
  return { seed: num(l, "seed"), rate: num(l, "rate") };
}

function trapInput(i: Input) {
  return {
    initial: str(i, "initial"),
    events: list(i, "events").map((e): TrapEvent => ({ t: num(e, "t"), state: str(e, "state") })),
    duration: num(i, "duration"),
    loss: trapLoss(i),
    getInterval: num(i, "getInterval"),
  };
}

export const READING_CALCS = {
  /** Reads per hour: { points, interval } → count. */
  "polling-reads-per-hour": (i: Input) => readsPerHour(num(i, "points"), num(i, "interval")),
  /** Highest value the gateway read, ℃. */
  "polling-max-seen": (i: Input) => polling(pollingInput(i)).maxSeen,
  /** The interval 2-1's question asks about: { signal, firstRead, intervals } → seconds (> peak). */
  "polling-question-interval": (i: Input) =>
    questionInterval(
      { signal: pollingInput({ ...i, interval: 1 }).signal, firstRead: num(i, "firstRead") },
      numbers(i, "intervals"),
    ),
  /** "seen" if a read fell inside the peak, else "missed". */
  "polling-peak": (i: Input) => (polling(pollingInput(i)).peakSeen ? "seen" : "missed"),
  /** Number of COV notifications (the first one, right after subscribing, included). */
  "cov-notifications": (i: Input) =>
    covNotify(covTruth(i), num(i, "increment"), num(i, "lifetime")).notifications.length,
  /** Whether a change of { delta } ℃ since the last notification is sent at { increment }: "sent" / "not sent". */
  "cov-sends": (i: Input) => (covSends(num(i, "delta"), num(i, "increment")) ? "sent" : "not sent"),
  /** Largest gap while subscribed, ℃. */
  "cov-gap-subscribed": (i: Input) =>
    covNotify(covTruth(i), num(i, "increment"), num(i, "lifetime")).gapWhileSubscribed,
  /** Largest gap after the lifetime ran out, ℃. */
  "cov-gap-expired": (i: Input) =>
    covNotify(covTruth(i), num(i, "increment"), num(i, "lifetime")).gapAfterExpiry,
  /** Lost traps as a 0/1 string by index: { count, seed, rate } → e.g. "010". */
  "trap-lost": (i: Input) =>
    lostTraps(num(i, "count"), { seed: num(i, "seed"), rate: num(i, "rate") })
      .map((l) => (l ? "1" : "0"))
      .join(""),
  /** Seconds until a GET reveals the first lost trap, or "never". */
  "trap-notice-delay": (i: Input) => trap(trapInput(i)).notices[0]?.delay ?? "never",
} as const;
