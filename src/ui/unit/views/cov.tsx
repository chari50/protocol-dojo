import { type CovResult, cov } from "../../../engine";
import { AhuCutaway } from "../../parts/ahu";
import { ControllerCabinet } from "../../parts/controller-cabinet";
import { Icon } from "../../parts/Icon";
import { formatSeconds, Timeline } from "../../parts/timeline";
import { registerReadingView } from "./reading";
import type { ReadingVariant } from "./reading-state";

/**
 * 2-2 COV. Only the inputs are written here; notifications, the deadband and the gap
 * after the subscription expires all come from src/engine/cov.ts.
 */
export interface CovVariant extends ReadingVariant {
  seed: number;
  base: number;
  /** A later, larger change (after the lifetime runs out). */
  jump: { at: number; delta: number };
  /** Subscription lifetime, s. The gateway does not subscribe again. */
  lifetime: number;
}

export const COV_DURATION = 600;
export const COV_TICK = 10;
export const COV_INCREMENTS = [0.1, 0.2, 0.5] as const;
const START_INCREMENT = 0.5;

export const COV_VARIANTS: readonly CovVariant[] = [
  { id: "2-2-a", seed: 5, base: 22, jump: { at: 520, delta: 1.2 }, lifetime: 480 },
  { id: "2-2-b", seed: 9, base: 24, jump: { at: 500, delta: -1 }, lifetime: 420 },
  { id: "2-2-h", seed: 17, base: 21, jump: { at: 540, delta: 1.5 }, lifetime: 480, holdout: true },
];

export function runCov(v: CovVariant, increment: number): CovResult {
  return cov({
    signal: { seed: v.seed, duration: COV_DURATION, tick: COV_TICK, base: v.base, jump: v.jump },
    increment,
    lifetime: v.lifetime,
  });
}

const c1 = (v: number) => v.toFixed(1);

function CovTimeline({ v, knob, r }: { v: CovVariant; knob: number; r: CovResult }) {
  const vals = r.truth.map((x) => x.v);
  const vMin = Math.min(...vals);
  const vMax = Math.max(...vals);
  const lo = vMin - 0.5;
  const hi = vMax + 0.4;
  const ticks = [...new Set([Math.round(vMin * 2) / 2, Math.round(vMax * 2) / 2])].filter(
    (t) => t > lo && t < hi,
  );
  const end = r.expiredAt ?? COV_DURATION;
  const bands = r.notifications.map((n, i) => ({
    t0: n.t,
    t1: Math.min(r.notifications[i + 1]?.t ?? end, end),
    lo: n.v - knob,
    hi: n.v + knob,
  }));
  const lastAt = (at: number) => [...r.notifications].reverse().find((n) => n.t <= at);
  return (
    <Timeline
      label={`還気温度の${formatSeconds(COV_DURATION)}間と、変化の幅 ${c1(knob)}℃ で届いた通知`}
      duration={COV_DURATION}
      frames={r.truth.map((x) => x.t)}
      resetKey={`${v.id}-${knob}`}
      chart={{
        min: lo,
        max: hi,
        ticks,
        truth: r.truth.map((x) => [x.t, x.v] as const),
        points: r.notifications.map((n) => ({ t: n.t, v: n.v, kind: "notify" as const })),
        bands,
      }}
      spans={
        r.expiredAt === null ? [] : [{ t0: r.expiredAt, t1: COV_DURATION, label: "購読切れ", tone: "danger" }]
      }
      legend={[
        { kind: "truth", label: "本当の温度" },
        { kind: "notify", label: "届いた通知" },
        { kind: "band", label: "届かない幅（不感帯）" },
      ]}
      describe={(at) => {
        const n = lastAt(at);
        const now = [...r.truth].reverse().find((x) => x.t <= at);
        const expired = r.expiredAt !== null && at >= r.expiredAt;
        return `${formatSeconds(at)}：最後に届いた値は ${n ? c1(n.v) : "—"}℃、本当の温度は ${now ? c1(now.v) : "—"}℃です。${expired ? "購読は切れています。" : ""}`;
      }}
    />
  );
}

function CovScene({ v, step }: { v: CovVariant; step: 1 | 3 | 4 }) {
  if (step === 4) return <ControllerCabinet value={c1(v.base)} />;
  if (step === 3) {
    return (
      <>
        <div class="wo-strip-cap">
          AHU-1 · 還気温度センサー
          <br />
          購読の期限は {v.lifetime}秒
        </div>
        <AhuCutaway view="full" alignEnd callout={false} />
      </>
    );
  }
  return (
    <>
      <AhuCutaway view="sensor" />
      <span class="wo-cloudchip">
        <Icon name="sensors" />
        変わったら知らせる <b>{c1(v.base)}℃</b>
      </span>
    </>
  );
}

registerReadingView<CovVariant, CovResult>({
  sim: "cov",
  termId: "T2-COV-01",
  variants: COV_VARIANTS,
  knob: {
    label: "変化の幅",
    options: COV_INCREMENTS,
    start: () => START_INCREMENT,
    text: (n) => `${c1(n)}℃`,
  },
  run: runCov,
  vars: (v) => ({ increment: c1(START_INCREMENT), lifetime: String(v.lifetime) }),
  panel: (v, knob, r) => ({
    device: "DDC-1",
    proto: "BACnet/IP",
    line: ["RA-T COV", `購読 ${v.lifetime}s`],
    big: { label: "COV_Increment", value: c1(knob), unit: "℃" },
    say: `変化の幅 ${c1(knob)}度。通知は ${r.notifications.length}回。購読中のずれは最大 ${c1(r.gapWhileSubscribed)}度、購読が切れたあとは ${c1(r.gapAfterExpiry)}度ずれたままです。`,
  }),
  Timeline: CovTimeline,
  Scene: CovScene,
  tried: {
    columns: ["幅", "届いた通知", "いちばん大きなずれ"],
    row: (_v, _n, r) => [
      { text: `${r.notifications.length}回` },
      {
        text: `購読中 ${c1(r.gapWhileSubscribed)}℃・切れたあと ${c1(r.gapAfterExpiry)}℃`,
        tone: r.gapAfterExpiry > 0 ? "ng" : "ok",
      },
    ],
  },
  // The smallest increment shows that even then the change after expiry never arrives.
  canLeave: (_v, seen) => seen.includes(Math.min(...COV_INCREMENTS)),
  touchHint: (ok) =>
    ok ? "幅をいちばん小さくしても、購読が切れたあとは届きません" : "幅をいちばん小さくすると次へ進めます",
  json: (v, knob) => ({
    point: "AHU-1.RA-T",
    value: c1(v.base),
    field: "cov_increment",
    fieldValue: c1(knob),
  }),
  nextPreview: "2-3",
});
