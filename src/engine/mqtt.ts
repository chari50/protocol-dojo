/**
 * Unit 6-6: the same item sent over HTTPS and over MQTT. Over HTTPS the gateway POSTs to each
 * API it is given (one request per destination). Over MQTT (OASIS MQTT 5.0 §1.2) the gateway is a
 * Client that publishes once to a topic on the Server, and the Server forwards the message to the
 * Clients whose subscriptions match. Only exact topic names are used here (no wildcards); QoS,
 * retain and sessions belong to 6-7 and are not modelled.
 */

export const SEND_METHODS = ["https", "mqtt"] as const;
export type SendMethod = (typeof SEND_METHODS)[number];

/**
 * Reads from minute 0, every `intervalMin`, before `durationMin` (the read at the end itself is
 * counted only when `includeEnd`).
 */
export function readsIn(durationMin: number, intervalMin: number, includeEnd = false): number {
  if (!(intervalMin > 0) || !(durationMin >= 0)) throw new RangeError("間隔は正の数");
  const whole = Math.floor(durationMin / intervalMin);
  const onEnd = whole * intervalMin === durationMin;
  if (onEnd) return includeEnd ? whole + 1 : whole;
  return whole + 1;
}

/** Requests the gateway sends for `reads` values to `apps` receiving apps. */
export function sendsFor(method: SendMethod, reads: number, apps: number): number {
  return method === "https" ? reads * apps : reads;
}

export interface Subscriber {
  app: string;
  /** Topics the app subscribed to (exact names). */
  topics: readonly string[];
}

/** The apps the MQTT server forwards a message on `topic` to. */
export function forwardedTo(topic: string, subs: readonly Subscriber[]): string[] {
  return subs.filter((s) => s.topics.includes(topic)).map((s) => s.app);
}
