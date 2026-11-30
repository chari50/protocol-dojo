import { describe, expect, it } from "vitest";
import { DIAG_STAGES, deviceRow, deviceState, exceptionHex, failingStage, stageNumber } from "./diag";

const base = { ping: true, connect: "ok", exception: null, points: 3, failing: 0 } as const;

describe("failingStage (5-5)", () => {
  it("stops at the first stage that fails, in the order ping → port → unit → reply", () => {
    expect(failingStage({ ...base, ping: false, connect: "timeout", failing: 3 })).toBe("reach");
    expect(failingStage({ ...base, connect: "refused", failing: 3 })).toBe("port");
    expect(failingStage({ ...base, connect: "timeout", failing: 3 })).toBe("port");
    expect(failingStage({ ...base, exception: 0x0b, failing: 3 })).toBe("unit");
    expect(failingStage({ ...base, exception: 0x0a, failing: 3 })).toBe("unit");
    expect(failingStage({ ...base, exception: 0x02, failing: 1 })).toBe("reply");
    expect(failingStage({ ...base, exception: 0x04, failing: 1 })).toBe("reply");
    expect(failingStage(base)).toBeNull();
  });

  it("puts a refused connection at the port stage even when ping gets no answer", () => {
    expect(failingStage({ ...base, ping: false, connect: "refused", failing: 3 })).toBe("port");
    expect(failingStage({ ...base, ping: false, connect: "timeout", failing: 3 })).toBe("reach");
  });

  it("puts a connection that gets no reply at all at stage 3", () => {
    expect(failingStage({ ...base, silent: true, failing: 2 })).toBe("unit");
    expect(() => failingStage({ ...base, connect: "timeout", silent: true })).toThrow();
    expect(() => failingStage({ ...base, exception: 2, silent: true })).toThrow();
  });

  it("lets a TCP connection pass stage 1 when the device ignores ping", () => {
    expect(failingStage({ ...base, ping: false })).toBeNull();
    expect(failingStage({ ...base, ping: false, exception: 2, failing: 1 })).toBe("reply");
  });

  it("numbers the stages from 1", () => {
    expect(DIAG_STAGES.map(stageNumber)).toEqual([1, 2, 3, 4]);
  });

  it("rejects scenarios that cannot happen", () => {
    expect(() => failingStage({ ...base, connect: "refused", exception: 2 })).toThrow();
    expect(() => failingStage({ ...base, exception: 99 })).toThrow();
    expect(() => failingStage({ ...base, failing: 4 })).toThrow();
    expect(() => failingStage({ ...base, points: 0 })).toThrow();
  });
});

describe("device rows (facility-point-gateway devicehealth)", () => {
  it("is DOWN when every point failed, FAILING when some did", () => {
    expect(deviceState(3, 3)).toBe("down");
    expect(deviceState(3, 1)).toBe("failing");
    expect(deviceState(3, 0)).toBe("ok");
    expect(deviceRow(3, 3)).toBe("3/3 points failing — DOWN");
    expect(deviceRow(1, 1)).toBe("1/1 point failing — DOWN");
    expect(() => deviceState(2, 3)).toThrow();
  });

  it("writes exception codes as two hex digits", () => {
    expect(exceptionHex(0x0b)).toBe("0B");
    expect(exceptionHex(2)).toBe("02");
  });
});
