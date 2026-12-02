import type { TestVector } from "./vectors";

/**
 * Test vectors of units 6-7 (mqttcut.ts) and 8-6 (snmpwire.ts), spread into TEST_VECTORS. Worked by
 * hand. 6-7: reads at minute 0, 1, 2, …; the publish of minute `cut_after` is lost on the way; reads
 * after it and before `back_at` are dropped (no outbox); levels 1・2 send the lost one again after
 * reconnecting. 8-6: every v2c message (request, response, Trap) carries the shared word in plain
 * text (RFC 1901 §3); a v3 authPriv message carries none.
 */

const A86 = [
  ["v2c", "get"],
  ["v2c", "response"],
  ["v2c", "get"],
  ["v2c", "response"],
  ["v2c", "trap"],
  ["v3", "get"],
  ["v3", "response"],
];
const B86 = [
  ["v2c", "get"],
  ["v2c", "response"],
  ["v2c", "get"],
  ["v2c", "response"],
  ["v2c", "get"],
  ["v2c", "response"],
  ["v2c", "trap"],
  ["v2c", "trap"],
  ["v3", "get"],
  ["v3", "response"],
];

export const THEME6786_VECTORS: readonly TestVector[] = [
  {
    id: "qos-a-level1",
    calc: "qos_delivered",
    input: { reads: 12, level: 1, cut_after: 3, back_at: 7.5 },
    expected: 8,
    note: "6-7-a: 13:00〜13:11 の12個。13:04〜13:07 の4個は切れている間に読んで捨て、13:03 は送り直す。12 − 4 = 8",
  },
  {
    id: "qos-a-level0",
    calc: "qos_delivered",
    input: { reads: 12, level: 0, cut_after: 3, back_at: 7.5 },
    expected: 7,
    note: "6-7-a を段階 0 と読むと、13:03 も届かず 12 − 4 − 1 = 7",
  },
  {
    id: "qos-a-down",
    calc: "qos_down_reads",
    input: { reads: 12, cut_after: 3, back_at: 7.5 },
    expected: 4,
    note: "6-7-a: 13:04・13:05・13:06・13:07（13:07:30 につなぎ直す前）",
  },
  {
    id: "qos-b-level0",
    calc: "qos_delivered",
    input: { reads: 12, level: 0, cut_after: 5, back_at: 7.5 },
    expected: 9,
    note: "6-7-b: 13:06・13:07 を捨て、段階 0 の 13:05 は送り直さない。12 − 2 − 1 = 9",
  },
  {
    id: "qos-b-level1",
    calc: "qos_delivered",
    input: { reads: 12, level: 1, cut_after: 5, back_at: 7.5 },
    expected: 10,
    note: "6-7-b を送り直すと読むと 12 − 2 = 10",
  },
  {
    id: "qos-h-level2",
    calc: "qos_delivered",
    input: { reads: 12, level: 2, cut_after: 1, back_at: 6.5 },
    expected: 7,
    note: "6-7-h: 13:02〜13:06 の5個を捨て、13:01 は送り直す。12 − 5 = 7",
  },
  {
    id: "qos-h-level0",
    calc: "qos_delivered",
    input: { reads: 12, level: 0, cut_after: 1, back_at: 6.5 },
    expected: 6,
    note: "6-7-h を段階 0 と読むと 12 − 5 − 1 = 6",
  },
  {
    id: "qos-copies-0-before",
    calc: "qos_copies",
    input: { level: 0, cut: "before" },
    expected: 0,
    note: "6-7 触る: 段階 0 は送りっぱなしで、着かなかった値は送り直さない",
  },
  {
    id: "qos-copies-0-after",
    calc: "qos_copies",
    input: { level: 0, cut: "after" },
    expected: 1,
    note: "6-7 触る: 段階 0 で着いた値は1回届く（受け取りの返事はない）",
  },
  {
    id: "qos-copies-1-before",
    calc: "qos_copies",
    input: { level: 1, cut: "before" },
    expected: 1,
    note: "6-7 触る: 段階 1 は返事が来ないので送り直し、1回届く",
  },
  {
    id: "qos-copies-1-after",
    calc: "qos_copies",
    input: { level: 1, cut: "after" },
    expected: 2,
    note: "6-7 触る: 段階 1 で返事だけ消えると、送り直した値を新しい1件として受け取り、2回届く",
  },
  {
    id: "qos-copies-2-before",
    calc: "qos_copies",
    input: { level: 2, cut: "before" },
    expected: 1,
    note: "6-7 触る: 段階 2 も送り直し、1回届く",
  },
  {
    id: "qos-copies-2-after",
    calc: "qos_copies",
    input: { level: 2, cut: "after" },
    expected: 1,
    note: "6-7 触る: 段階 2 で返事が消えても、サーバーは同じ番号の値を配り直さず、1回届く",
  },
  {
    id: "wire-a-all",
    calc: "wire_word_visible",
    input: { packets: A86 },
    expected: 5,
    note: "8-6-a: v2c の要求2・返事2・Trap 1 の5個。v3 の2個には合言葉の欄がない",
  },
  {
    id: "wire-a-requests",
    calc: "wire_word_visible",
    input: { packets: A86, how: "requests" },
    expected: 2,
    note: "8-6-a を要求だけと読むと2個",
  },
  {
    id: "wire-a-notrap",
    calc: "wire_word_visible",
    input: { packets: A86, how: "noTrap" },
    expected: 4,
    note: "8-6-a で Trap を数え忘れると4個",
  },
  {
    id: "wire-a-every",
    calc: "wire_word_visible",
    input: { packets: A86, how: "every" },
    expected: 7,
    note: "8-6-a で v3 も数えると7個",
  },
  {
    id: "wire-b-all",
    calc: "wire_word_visible",
    input: { packets: B86 },
    expected: 8,
    note: "8-6-b: v2c の要求3・返事3・Trap 2 の8個",
  },
];
