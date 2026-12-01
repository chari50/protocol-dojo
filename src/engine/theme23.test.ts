import { describe, expect, it } from "vitest";
import {
  agreeingNeighbour,
  agreesAt,
  answersWhoIs,
  directRead,
  inValidRange,
  planReadBlocks,
  readAt,
  readQuantityReply,
  refreshSeconds,
  registersCovered,
  registersDelivered,
  requestQuantities,
  requestsFor,
  roundFits,
  roundSeconds,
  sendablePerSecond,
  whoIs,
} from "./index";

describe("bulk reads (2-5)", () => {
  it("answers 1..125 registers and refuses others with exception 03", () => {
    expect(readQuantityReply(1)).toEqual({ kind: "values", count: 1 });
    expect(readQuantityReply(125)).toEqual({ kind: "values", count: 125 });
    expect(readQuantityReply(126)).toEqual({ kind: "exception", code: 3 });
    expect(readQuantityReply(0)).toEqual({ kind: "exception", code: 3 });
    expect(() => readQuantityReply(1.5)).toThrow(RangeError);
  });

  it("counts requests, covered registers and the round in whole milliseconds", () => {
    expect(requestsFor(500, 1)).toBe(500);
    expect(requestsFor(500, 125)).toBe(4);
    expect(requestsFor(300, 125)).toBe(3);
    expect(registersCovered(125, 2)).toBe(250);
    expect(roundSeconds(500, 0.05)).toBe(25);
    expect(roundSeconds(3, 0.05)).toBe(0.15);
    expect(roundFits(1, 1)).toBe(true);
    expect(roundFits(1.05, 1)).toBe(false);
  });

  it("splits the round into full requests and a last one with the rest", () => {
    expect(requestQuantities(500, 126)).toEqual([126, 126, 126, 122]);
    expect(requestQuantities(500, 125)).toEqual([125, 125, 125, 125]);
    expect(requestQuantities(500, 64).at(-1)).toBe(52);
    expect(registersDelivered(500, 126)).toBe(122);
    expect(registersDelivered(500, 64)).toBe(500);
    expect(sendablePerSecond(0.05)).toBe(20);
    expect(sendablePerSecond(0.3)).toBe(3);
  });

  it("starts the next round on the first tick after the round ends (scheduler.py `next_tick <= now`)", () => {
    expect(refreshSeconds(25, 1)).toBe(26);
    expect(refreshSeconds(2.5, 1)).toBe(3);
    expect(refreshSeconds(0.4, 1)).toBe(1);
    expect(refreshSeconds(10, 5)).toBe(15);
  });

  it("plans blocks like the product: runs cut at max, gaps never bridged", () => {
    expect(planReadBlocks([0, 1, 2, 3], 2)).toEqual([
      { start: 0, count: 2 },
      { start: 2, count: 2 },
    ]);
    expect(planReadBlocks([5, 0, 1, 7], 64)).toEqual([
      { start: 0, count: 2 },
      { start: 5, count: 1 },
      { start: 7, count: 1 },
    ]);
    const all = Array.from({ length: 300 }, (_, i) => i);
    expect(planReadBlocks(all, 64).map((b) => b.count)).toEqual([64, 64, 64, 64, 44]);
  });
});

describe("checking a list against the device (3-5)", () => {
  const dev = { holding_register: { 11: 24.6, 12: 20.3, 13: 16.2 } }; // addresses 10, 11, 12
  it("a shifted address returns the neighbour's value, past the end an exception", () => {
    expect(readAt(dev, 11)).toMatchObject({ kind: "value", value: 20.3 });
    expect(readAt(dev, 13)).toMatchObject({ kind: "exception", code: 2 });
  });
  it("only the meter tells them apart; the range does not", () => {
    expect(inValidRange(20.3, 0, 50)).toBe(true);
    expect(agreesAt(dev, 11, 16, 0.5)).toBe(false);
    expect(agreeingNeighbour(dev, 11, 16, 0.5)).toBe(12);
    expect(agreeingNeighbour(dev, 11, 99, 0.5)).toBeNull();
  });
});

describe("Who-Is with a range (3-6)", () => {
  const devs = [
    { name: "a", instance: 10, ip: "192.0.2.21" },
    { name: "b", instance: 11, ip: "192.0.2.22" },
    { name: "c", instance: 12, ip: "198.51.100.5" },
  ];
  it("includes both limits; no range means everyone on the subnet", () => {
    expect(answersWhoIs(10, { low: 10, high: 10 })).toBe(true);
    expect(answersWhoIs(9, { low: 10, high: 11 })).toBe(false);
    expect(answersWhoIs(12, null)).toBe(true);
    expect(whoIs(devs, "192.0.2.0/24", null)).toEqual({ reached: ["a", "b"], replies: ["a", "b"] });
    expect(whoIs(devs, "192.0.2.0/24", { low: 11, high: 12 })).toEqual({
      reached: ["a", "b"],
      replies: ["b"],
    });
    expect(() => whoIs(devs, "192.0.2.0/24", { low: 5, high: 4 })).toThrow(RangeError);
    expect(() => answersWhoIs(1, { low: 0, high: 4194304 })).toThrow(RangeError);
  });
  it("a direct read reaches one device only", () => {
    expect(directRead(devs, "192.0.2.22")).toEqual(["b"]);
  });
});
