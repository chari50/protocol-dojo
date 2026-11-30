import { describe, expect, it } from "vitest";
import { hiddenFailures, qualityOf, readPoint, sendItem, sendSeries, sentText } from "./quality";
import { formatGap, threeTimes, threeTimesIso, tsGapSeconds } from "./timestamps";

const V = [7.2, 7.3, 7.3, 7.4, 7.5, 7.5];

describe("quality (5-1)", () => {
  it("maps no answer to comm_error, a Bad status to bad, and a read value to good", () => {
    expect(qualityOf(readPoint(7.2, "comm"))).toBe("comm_error");
    expect(qualityOf(readPoint(7.2, "sensor"))).toBe("bad");
    expect(qualityOf(readPoint(7.2, "none"))).toBe("good");
    // A Bad status carries no value (OPC 10000-4 §7.11.1), like no answer at all.
    expect(readPoint(7.2, "sensor").value).toBeNull();
  });

  it("fills the previous value without a quality, or sends null with a quality", () => {
    const fill = sendSeries(V, 3, "comm", "fill");
    expect(fill.map((s) => s.value)).toEqual([7.2, 7.3, 7.3, 7.3, 7.3, 7.3]);
    expect(fill.every((s) => s.quality === undefined)).toBe(true);
    const q = sendSeries(V, 3, "sensor", "quality");
    expect(q.slice(3)).toEqual([
      { value: null, quality: "bad" },
      { value: null, quality: "bad" },
      { value: null, quality: "bad" },
    ]);
    expect(q[0]).toEqual({ value: 7.2, quality: "good" });
  });

  it("counts the filled reads that look normal", () => {
    expect(hiddenFailures(V, 3, "comm", "fill")).toBe(3);
    expect(hiddenFailures(V, 3, "sensor", "fill")).toBe(3);
    expect(hiddenFailures(V, 3, "comm", "quality")).toBe(0);
    expect(hiddenFailures(V, 3, "none", "fill")).toBe(0);
  });

  it("keeps null when nothing was read before", () => {
    expect(sendItem(readPoint(1, "comm"), null, "fill")).toEqual({ value: null });
    expect(sentText({ value: null })).toBe("value=null, quality=なし");
  });

  it("rejects broken input", () => {
    expect(() => sendSeries([Number.NaN], 0, "comm", "fill")).toThrow();
    expect(() => sendSeries(V, -1, "comm", "fill")).toThrow();
  });
});

describe("three times (5-2)", () => {
  const readAt = Date.parse("2026-11-30T10:05:00+09:00");

  it("puts the source time before the read and the cloud time after the outbox wait", () => {
    const t = threeTimesIso(threeTimes(readAt, 30, 60, 2), 540);
    expect(t).toEqual({
      source_ts: "2026-11-30T10:04:30+09:00",
      gateway_ts: "2026-11-30T10:05:00+09:00",
      received_ts: "2026-11-30T11:05:02+09:00",
    });
    expect(threeTimesIso(threeTimes(readAt, null, 0, 2), 540).source_ts).toBeNull();
  });

  it("measures gaps across offsets and formats them", () => {
    expect(tsGapSeconds("2026-11-30T01:05:00Z", "2026-11-30T10:05:00+09:00")).toBe(0);
    expect(tsGapSeconds("2026-11-30T10:05:00+09:00", "2026-11-30T10:04:30+09:00")).toBe(-30);
    expect(formatGap(3602)).toBe("1時間0分2秒");
    expect(formatGap(602)).toBe("10分2秒");
    expect(formatGap(-30)).toBe("−30秒");
    expect(() => formatGap(1.5)).toThrow();
    expect(() => tsGapSeconds("x", "2026-11-30T10:05:00+09:00")).toThrow();
    expect(() => threeTimes(readAt, -1, 0, 0)).toThrow();
  });
});
