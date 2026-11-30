import { type CovCase, type CovResult, cov, covCases } from "../../../engine";
import { AhuCutaway } from "../../parts/ahu";
import { ControllerCabinet } from "../../parts/controller-cabinet";
import { Icon } from "../../parts/Icon";
import { formatSeconds, Timeline } from "../../parts/timeline";
import { registerReadingView } from "./reading";
import type { ReadingVariant } from "./reading-state";

/**
 * 2-2 COV. The device's COV_Increment is a setting of the device: the learner reads it
 * and does not change it (changing it would be a write to the device). The knob steps
 * through three changes in the record; for each, the learner guesses whether it is sent
 * before the result is shown. Notifications, the cases and why each is (not) sent all
 * come from src/engine/cov.ts. Only the inputs are written here.
 */
export interface CovVariant extends ReadingVariant {
  seed: number;
  base: number;
  /** COV_Increment set in the device, ℃ (read, never changed by the gateway). */
  increment: number;
  /** A later, larger change (after the lifetime runs out). */
  jump: { at: number; delta: number };
  /** Subscription lifetime, s. The gateway does not subscribe again. */
  lifetime: number;
}

export const COV_DURATION = 600;
export const COV_TICK = 10;
/** The knob: which of the three changes (covCases) is shown. */
export const COV_CASES = [0, 1, 2] as const;

export const COV_VARIANTS: readonly CovVariant[] = [
  { id: "2-2-a", seed: 5, base: 22, increment: 0.3, jump: { at: 520, delta: 1.2 }, lifetime: 480 },
  { id: "2-2-b", seed: 9, base: 24, increment: 0.3, jump: { at: 500, delta: -1 }, lifetime: 420 },
  {
    id: "2-2-h",
    seed: 17,
    base: 21,
    increment: 0.3,
    jump: { at: 540, delta: 1.5 },
    lifetime: 480,
    holdout: true,
  },
];

const inputOf = (v: CovVariant) => ({
  signal: { seed: v.seed, duration: COV_DURATION, tick: COV_TICK, base: v.base, jump: v.jump },
  increment: v.increment,
  lifetime: v.lifetime,
});

export interface CovRun extends CovResult {
  /** The change the knob points at. */
  at: CovCase;
}

export function runCov(v: CovVariant, k: number): CovRun {
  const cases = covCases(inputOf(v));
  const at = cases[k];
  if (!at) throw new RangeError(`${v.id} has no change ${k + 1}`);
  return { ...cov(inputOf(v)), at };
}

const c1 = (v: number) => v.toFixed(1);
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${c1(Math.abs(v))}`;

function CovTimeline({
  v,
  knob,
  r,
  revealed,
}: {
  v: CovVariant;
  knob: number;
  r: CovRun;
  revealed: boolean;
}) {
  const vals = r.truth.map((x) => x.v);
  const vMin = Math.min(...vals);
  const vMax = Math.max(...vals);
  const lo = vMin - 0.5;
  const hi = vMax + 0.4;
  const ticks = [...new Set([Math.round(vMin * 2) / 2, Math.round(vMax * 2) / 2])].filter(
    (t) => t > lo && t < hi,
  );
  // Until the learner has guessed, nothing from the chosen change on is shown.
  const shown = r.notifications.filter((n) => n.t < r.at.t || (revealed && n.t <= r.at.t));
  const truth = r.truth.filter((x) => x.t <= r.at.t);
  const end = Math.min(r.expiredAt ?? COV_DURATION, r.at.t);
  const bands = shown.map((n, i) => ({
    t0: n.t,
    t1: Math.min(shown[i + 1]?.t ?? end, end),
    lo: n.v - v.increment,
    hi: n.v + v.increment,
  }));
  const spans: { t0: number; t1: number; label: string; tone: "signal" | "danger" }[] = [
    {
      t0: Math.max(0, r.at.t - COV_TICK / 2),
      t1: r.at.t + COV_TICK / 2,
      label: `変化${knob + 1}`,
      tone: "signal",
    },
  ];
  if (revealed && r.expiredAt !== null && r.at.t >= r.expiredAt)
    spans.push({ t0: r.expiredAt, t1: COV_DURATION, label: "購読切れ", tone: "danger" });
  return (
    <Timeline
      label={`還気温度の${formatSeconds(COV_DURATION)}間のうち、変化${knob + 1}（${r.at.t}秒）までと、届いた通知`}
      duration={COV_DURATION}
      frames={truth.map((x) => x.t)}
      resetKey={`${v.id}-${knob}-${revealed}`}
      chart={{
        min: lo,
        max: hi,
        ticks,
        truth: truth.map((x) => [x.t, x.v] as const),
        points: shown.map((n) => ({ t: n.t, v: n.v, kind: "notify" as const })),
        bands,
      }}
      spans={spans}
      legend={[
        { kind: "truth", label: "本当の温度" },
        { kind: "notify", label: "届いた通知" },
        { kind: "band", label: "届かない幅（不感帯）" },
      ]}
      describe={(at) => {
        const n = [...shown].reverse().find((x) => x.t <= at);
        const now = [...truth].reverse().find((x) => x.t <= at);
        return `${formatSeconds(at)}：最後に届いた値は ${n ? c1(n.v) : "—"}℃、本当の温度は ${now ? c1(now.v) : "—"}℃です。`;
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
          <br />幅 {c1(v.increment)}℃・購読の期限は {v.lifetime}秒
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

function why(v: CovVariant, c: CovCase): string {
  const d = c1(Math.abs(c.delta));
  if (c.why === "over") return `届きます。差 ${d}℃ が、幅 ${c1(v.increment)}℃ 以上になったためです。`;
  if (c.why === "small") return `届きません。差 ${d}℃ は、幅 ${c1(v.increment)}℃ より小さいためです。`;
  return `届きません。差 ${d}℃ は幅以上ですが、購読の期限（${v.lifetime}秒）が切れているためです。`;
}

const GUESSES = [
  { id: "sent", label: "届く" },
  { id: "not", label: "届かない" },
] as const;

registerReadingView<CovVariant, CovRun>({
  sim: "cov",
  termId: "T2-COV-01",
  variants: COV_VARIANTS,
  knob: {
    label: "見る変化",
    options: COV_CASES,
    start: () => 0,
    text: (n) => `変化${n + 1}`,
    prevLabel: "前の変化",
    nextLabel: "次の変化",
  },
  run: runCov,
  vars: (v) => ({ increment: c1(v.increment), lifetime: String(v.lifetime) }),
  guess: {
    question: (v, k, r) =>
      `変化${k + 1}（${r.at.t}秒）：前回の通知 ${c1(r.at.last)}℃ → いま ${c1(r.at.now)}℃（差 ${signed(r.at.delta)}℃）。機器の幅は ${c1(v.increment)}℃ です。通知は届く？`,
    options: GUESSES,
    result: (v, _k, r) => ({ answer: r.at.sent ? "sent" : "not", text: why(v, r.at) }),
  },
  panel: (v, k, r, revealed) => ({
    device: "DDC-1",
    proto: "BACnet/IP",
    line: [`COV_Increment ${c1(v.increment)}℃（設定）`, `購読 ${v.lifetime}s`],
    big: { label: `変化${k + 1}・${r.at.t}秒`, value: signed(r.at.delta), unit: "℃" },
    say: `変化${k + 1}、${r.at.t}秒。前回の通知から ${signed(r.at.delta)}度。機器の幅は ${c1(v.increment)}度。${revealed ? why(v, r.at) : "届くかどうか、予想してください。"}`,
  }),
  Timeline: CovTimeline,
  Scene: CovScene,
  tried: {
    columns: ["変化", "前回の通知からの差", "届いたか"],
    row: (_v, _k, r, guess) => [
      { text: `${signed(r.at.delta)}℃（${r.at.t}秒）` },
      guess === undefined
        ? { text: "予想してから表示" }
        : {
            text: `${r.at.sent ? "届いた" : "届かない"}（${(guess === "sent") === r.at.sent ? "予想どおり" : "予想と違う"}）`,
            tone: (guess === "sent") === r.at.sent ? "ok" : "ng",
          },
    ],
  },
  canLeave: (_v, _seen, _run, guesses) => COV_CASES.every((k) => k in guesses),
  touchHint: (ok) =>
    ok ? "3つの変化を確かめました" : "3つの変化を、それぞれ予想してから確かめると次へ進めます",
  json: (v) => ({
    point: "AHU-1.RA-T",
    value: c1(v.base),
    field: "cov_increment",
    fieldValue: c1(v.increment),
  }),
  nextPreview: "2-3",
});
