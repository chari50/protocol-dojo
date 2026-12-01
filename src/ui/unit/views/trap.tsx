import { getsPerHour, knownStateAt, stateAt, type TrapEvent, type TrapResult, trap } from "../../../engine";
import { Icon } from "../../parts/Icon";
import { formatSeconds, Timeline } from "../../parts/timeline";
import { registerReadingView } from "./reading";
import type { ReadingVariant } from "./reading-state";

/**
 * 2-3 Trap. Only the inputs are written here: the UPS's state changes and the seed and
 * loss rate of the busy line. Which trap is lost, and when polling reveals it, come from
 * src/engine/trap.ts.
 */
export interface TrapVariant extends ReadingVariant {
  events: readonly TrapEvent[];
  seed: number;
  rate: number;
}

export const TRAP_DURATION = 600;
export const TRAP_INITIAL = "通常";
/** Seconds between the gateway's own reads of the UPS state; 0 = none. */
export const TRAP_POLLS = [0, 300, 60] as const;

export const TRAP_VARIANTS: readonly TrapVariant[] = [
  {
    id: "2-3-a",
    events: [
      { t: 90, state: "電池運転" },
      { t: 305, state: "電池残り少ない" },
      { t: 480, state: "通常" },
    ],
    seed: 1,
    rate: 0.3,
  },
  {
    id: "2-3-b",
    events: [
      { t: 150, state: "電池運転" },
      { t: 330, state: "電池残り少ない" },
      { t: 510, state: "通常" },
    ],
    seed: 8,
    rate: 0.3,
  },
  {
    id: "2-3-h",
    events: [
      { t: 60, state: "電池運転" },
      { t: 240, state: "電池残り少ない" },
      { t: 425, state: "通常" },
    ],
    seed: 2,
    rate: 0.3,
    holdout: true,
  },
];

export function runTrap(v: TrapVariant, poll: number): TrapResult {
  return trap({
    initial: TRAP_INITIAL,
    events: v.events,
    duration: TRAP_DURATION,
    loss: { seed: v.seed, rate: v.rate },
    getInterval: poll,
  });
}

const pollText = (n: number) => (n > 0 ? `${n}秒` : "なし");
const noticeText = (r: TrapResult) => {
  const n = r.notices[0];
  if (!n) return "消えた通知なし";
  return n.delay === null ? "気づけない" : `${n.delay}秒後に気づく`;
};

const sayNotice = (r: TrapResult) => {
  const n = r.notices[0];
  if (!n) return "消えた通知はありません。";
  return n.delay === null ? "消えた通知に気づけません。" : `消えた通知に ${n.delay}秒後に気づきます。`;
};

function TrapTimeline({ v, knob, r }: { v: TrapVariant; knob: number; r: TrapResult }) {
  const input = { initial: TRAP_INITIAL, events: v.events };
  const noticed = new Set(r.notices.map((n) => n.noticedAt));
  return (
    <Timeline
      label={`UPS-1 の${formatSeconds(TRAP_DURATION)}間。送った Trap、届いた Trap、ポーリング ${pollText(knob)}`}
      duration={TRAP_DURATION}
      frames={[...r.sent.map((s) => s.t), ...r.gets.map((g) => g.t)]}
      resetKey={`${v.id}-${knob}`}
      lanes={[
        {
          label: "UPS-1 が送った",
          marks: r.sent.map((s) => ({ t: s.t, kind: "send" as const, label: s.state })),
        },
        {
          label: "ゲートウェイに届いた",
          marks: r.sent.map((s) => ({
            t: s.t,
            kind: s.lost ? ("lost" as const) : ("recv" as const),
            label: s.lost ? "消えた" : undefined,
          })),
        },
        {
          label: `ポーリング（${pollText(knob)}）`,
          marks: r.gets.map((g) => ({
            t: g.t,
            kind: "get" as const,
            label: noticed.has(g.t) ? "気づく" : undefined,
          })),
        },
      ]}
      spans={r.notices.map((n) => ({
        t0: n.sentAt,
        t1: n.noticedAt ?? v.events[n.index + 1]?.t ?? TRAP_DURATION,
        label: n.noticedAt === null ? "気づけない" : `気づくまで ${n.delay}秒`,
        tone: "danger" as const,
      }))}
      legend={[
        { kind: "send", label: "送った Trap" },
        { kind: "recv", label: "届いた" },
        { kind: "lost", label: "消えた" },
        { kind: "get", label: "ポーリング" },
      ]}
      describe={(at) =>
        `${formatSeconds(at)}：UPS-1 は「${stateAt(input, at)}」。ゲートウェイが知っているのは「${knownStateAt(TRAP_INITIAL, r, at)}」です。`
      }
    />
  );
}

function TrapScene({ step }: { v: TrapVariant; step: 1 | 3 | 4 }) {
  return (
    <div
      class="rd-flow"
      role="img"
      aria-label="電気室の UPS-1 が、状態の知らせ（Trap）をゲートウェイへ一方的に送る様子。返事はありません。"
    >
      <div class="rd-node">
        <Icon name="battery_alert" />
        <b>UPS-1</b>
        <small>電気室</small>
      </div>
      <div class="rd-wire">
        <span class="rd-pkt">Trap</span>
        <span class="rd-noreply">{step === 4 ? "Trap ＋ ポーリング" : "返事はなし"}</span>
      </div>
      <div class="rd-node gw">
        <Icon name="router" />
        <b>ゲートウェイ</b>
        <small>待ち受け</small>
      </div>
    </div>
  );
}

registerReadingView<TrapVariant, TrapResult>({
  sim: "trap",
  termId: "T2-TRAP-01",
  variants: TRAP_VARIANTS,
  nextPreview: "2-4",
  knob: {
    label: "ポーリングの間隔",
    options: TRAP_POLLS,
    start: () => 0,
    text: pollText,
  },
  run: runTrap,
  vars: (v) => {
    const r = runTrap(v, 0);
    const first = r.notices[0];
    return {
      lost: String(r.lostCount),
      lost_state: first ? (v.events[first.index]?.state ?? "") : "",
    };
  },
  panel: (_v, knob, r) => ({
    device: "ゲートウェイ",
    proto: "SNMP",
    line: ["UPS-1 状態", `${getsPerHour(knob)}回/時`],
    big: { label: "ポーリング", value: pollText(knob).replace("秒", ""), unit: knob > 0 ? "秒" : "" },
    say: `ポーリングの間隔 ${pollText(knob)}。${sayNotice(r)}1時間に${getsPerHour(knob)}回読みます。`,
  }),
  Timeline: TrapTimeline,
  Scene: TrapScene,
  tried: {
    columns: ["間隔", "消えた通知に", "1時間に読む回数"],
    row: (_v, knob, r) => [
      { text: noticeText(r), tone: r.notices[0]?.delay === null ? "ng" : "ok" },
      { text: `${getsPerHour(knob)}回` },
    ],
  },
  canLeave: (_v, seen, run) => seen.some((n) => run(n).notices.some((x) => x.delay !== null)),
  touchHint: (ok, all) =>
    ok
      ? all
        ? "3つの間隔をすべて試しました"
        : "ポーリングで、消えた通知に気づけました"
      : "消えた通知に気づける間隔を見つけるか、すべて試すと次へ進めます",
  json: () => ({ point: "UPS-1.STATUS", value: '"電池運転"', field: "source", fieldValue: '"trap"' }),
});
