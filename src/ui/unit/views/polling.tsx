import { type PollingResult, polling, questionInterval, readsPerHour } from "../../../engine";
import { AhuCutaway } from "../../parts/ahu";
import { ControllerCabinet } from "../../parts/controller-cabinet";
import { Icon } from "../../parts/Icon";
import { formatSeconds, Timeline } from "../../parts/timeline";
import { registerReadingView } from "./reading";
import type { ReadingVariant } from "./reading-state";

/**
 * 2-1 polling. Only the inputs are written here; what the gateway reads, whether it
 * catches the peak and how many reads it costs all come from src/engine/polling.ts.
 */
export interface PollingVariant extends ReadingVariant {
  seed: number;
  /** Base return-air temperature, ℃. */
  base: number;
  /** The short temperature peak (s, s, ℃). */
  peak: { start: number; length: number; rise: number };
  /** When the gateway happens to make its first read, s. */
  firstRead: number;
}

export const POLLING_DURATION = 600;
/** Points the gateway reads in the whole building (for the load). */
export const POLLING_POINTS = 300;
export const POLLING_INTERVALS = [10, 30, 60, 120] as const;
const WOBBLE = 0.1;

export const POLLING_VARIANTS: readonly PollingVariant[] = [
  { id: "2-1-a", seed: 11, base: 23.5, peak: { start: 200, length: 20, rise: 2.5 }, firstRead: 7 },
  { id: "2-1-b", seed: 23, base: 22.8, peak: { start: 410, length: 25, rise: 2 }, firstRead: 13 },
  {
    id: "2-1-h",
    seed: 37,
    base: 24.1,
    peak: { start: 330, length: 15, rise: 3 },
    firstRead: 4,
    holdout: true,
  },
];

const signalOf = (v: PollingVariant) => ({
  seed: v.seed,
  duration: POLLING_DURATION,
  base: v.base,
  wobble: WOBBLE,
  peak: v.peak,
});

/**
 * The interval the question asks about and the knob starts at: from src/engine, always
 * longer than the peak and missing it (so 予想 and 触る agree).
 */
export function startInterval(v: PollingVariant): number {
  return questionInterval({ signal: signalOf(v), firstRead: v.firstRead }, POLLING_INTERVALS);
}

export interface PollingRun extends PollingResult {
  reads: number;
}

export function runPolling(v: PollingVariant, interval: number): PollingRun {
  const r = polling({
    signal: signalOf(v),
    interval,
    firstRead: v.firstRead,
  });
  return { ...r, reads: readsPerHour(POLLING_POINTS, interval) };
}

const fmtN = (n: number) => n.toLocaleString("ja-JP");
const c1 = (v: number) => v.toFixed(1);

function PollingTimeline({ v, knob, r }: { v: PollingVariant; knob: number; r: PollingRun }) {
  const lo = Math.floor(v.base - 1);
  const hi = Math.ceil(v.base + v.peak.rise + 0.5);
  return (
    <Timeline
      label={`還気温度の${formatSeconds(POLLING_DURATION)}間と、${knob}秒ごとに読んだ値`}
      duration={POLLING_DURATION}
      frames={r.samples.map((s) => s.t)}
      resetKey={`${v.id}-${knob}`}
      chart={{
        min: lo,
        max: hi,
        ticks: [lo + 1, hi - 1],
        truth: r.truth.map((val, t) => [t, val] as const),
        points: r.samples.map((s) => ({ t: s.t, v: s.v, kind: "read" as const })),
      }}
      spans={[
        {
          t0: v.peak.start,
          t1: v.peak.start + v.peak.length,
          label: `温度の山 ${v.peak.length}秒`,
          tone: "signal",
        },
      ]}
      legend={[
        { kind: "truth", label: "本当の温度" },
        { kind: "read", label: "ゲートウェイが読んだ値" },
      ]}
      describe={(at) => {
        const last = [...r.samples].reverse().find((s) => s.t <= at);
        const now = r.truth[Math.floor(at)];
        return `${formatSeconds(at)}：${last ? `最後に読んだ値は ${c1(last.v)}℃` : "まだ読んでいません"}。本当の温度は ${now === undefined ? "—" : c1(now)}℃です。`;
      }}
    />
  );
}

function PollingScene({ v, step }: { v: PollingVariant; step: 1 | 3 | 4 }) {
  if (step === 3) {
    return (
      <>
        <div class="wo-strip-cap">
          AHU-1 · 還気温度センサー
          <br />
          ゲートウェイは決まった間隔で読みに行きます
        </div>
        <AhuCutaway view="full" alignEnd callout={false} />
      </>
    );
  }
  if (step === 4) return <ControllerCabinet value={c1(v.base)} />;
  return (
    <>
      <AhuCutaway view="sensor" />
      <span class="wo-cloudchip">
        <Icon name="schedule" />
        {startInterval(v)}秒ごとに読む <b>{c1(v.base)}℃</b>
      </span>
    </>
  );
}

registerReadingView<PollingVariant, PollingRun>({
  sim: "polling",
  termId: "T2-POLLING-01",
  variants: POLLING_VARIANTS,
  knob: {
    label: "読む間隔",
    options: POLLING_INTERVALS,
    start: startInterval,
    text: (n) => `${n}秒`,
  },
  run: runPolling,
  vars: (v) => ({
    interval: String(startInterval(v)),
    peak: String(v.peak.length),
  }),
  panel: (_v, knob, r) => ({
    device: "ゲートウェイ",
    proto: "Modbus TCP",
    line: ["RA-T 還気温度", `MAX ${c1(r.maxSeen)}℃`],
    big: { label: "読む間隔", value: String(knob), unit: "秒" },
    say: `読む間隔 ${knob}秒。温度の山は${r.peakSeen ? "記録に残ります" : "記録に残りません"}。読んだ最高は ${c1(r.maxSeen)}度。${POLLING_POINTS}点で1時間に${fmtN(r.reads)}回読みます。`,
  }),
  Timeline: PollingTimeline,
  Scene: PollingScene,
  tried: {
    columns: ["間隔", "温度の山", `1時間に読む回数（${POLLING_POINTS}点）`],
    row: (_v, _n, r) => [
      { text: r.peakSeen ? `見えた ${c1(r.maxSeen)}℃` : "見えない", tone: r.peakSeen ? "ok" : "ng" },
      { text: `${fmtN(r.reads)}回` },
    ],
  },
  // Seen the peak caught and missed at least once each.
  canLeave: (_v, seen, run) => {
    const res = seen.map((n) => run(n).peakSeen);
    return res.includes(true) && res.includes(false);
  },
  touchHint: (ok, all) =>
    ok
      ? all
        ? "4つの間隔をすべて試しました"
        : "山が見える間隔と見えない間隔を比べられました"
      : "山が見える間隔と見えない間隔の両方を試すと次へ進めます",
  json: (v, knob) => ({
    point: "AHU-1.RA-T",
    value: c1(v.base),
    field: "interval_s",
    fieldValue: String(knob),
  }),
  nextPreview: "2-2",
});
