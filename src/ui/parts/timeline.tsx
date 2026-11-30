import { useEffect, useId, useMemo, useState } from "preact/hooks";
import { Icon } from "./Icon";
import "./timeline.css";

/**
 * Timeline — what happened over time, frame by frame.
 *
 * A value chart (the true value as a line, what the gateway got as marks) and/or rows of
 * events (sent, lost, received, GET), on one time axis. It plays by stepping through
 * `frames` (each new mark appears with the 0.2s "value changed" motion), and can be paused,
 * stepped one frame back or forward, or sent to the start, with the buttons or the keyboard
 * (focus the chart: ← → step, Home / End, Space play / pause).
 *
 * With prefers-reduced-motion it never plays by itself: it shows the whole record at once
 * (the last frame), and stepping still works.
 */
export type MarkKind = "read" | "notify" | "send" | "lost" | "recv" | "get" | "missed";

export interface TimelinePoint {
  t: number;
  v: number;
  kind: "read" | "notify";
}

export interface TimelineLane {
  label: string;
  marks: readonly { t: number; kind: MarkKind; label?: string }[];
}

export interface TimelineSpan {
  t0: number;
  t1: number;
  label: string;
  tone: "signal" | "danger";
}

export interface TimelineChart {
  min: number;
  max: number;
  /** Labels on the value axis. */
  ticks: readonly number[];
  /** The true value: [t, v] pairs. */
  truth: readonly (readonly [number, number])[];
  points: readonly TimelinePoint[];
  /** Value ranges over time, e.g. a COV deadband around the last notified value. */
  bands?: readonly { t0: number; t1: number; lo: number; hi: number }[];
}

export interface TimelineProps {
  /** Accessible name of the whole part, e.g. "還気温度の10分間". */
  label: string;
  /** Seconds. */
  duration: number;
  /** Times the playhead stops at (0 and duration are added). */
  frames: readonly number[];
  chart?: TimelineChart;
  lanes?: readonly TimelineLane[];
  spans?: readonly TimelineSpan[];
  /** Legend entries, shown under the chart. */
  legend?: readonly { kind: MarkKind | "truth" | "band"; label: string }[];
  /** What the current frame shows, in words (also read out when paused). */
  describe: (t: number) => string;
  /** Change it to start over from 0 (e.g. when the knob changes). */
  resetKey?: string | number;
}

/** "3分20秒", "10分", "0秒". */
export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  if (m === 0) return `${r}秒`;
  return r === 0 ? `${m}分` : `${m}分${r}秒`;
}

const W = 340;
const L = 34;
const R = 10;
const TOP = 16;
const CH = 112;
const LANE = 46;
const AXIS = 18;

function reduced(): boolean {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function useReducedMotion(): boolean {
  const [still, setStill] = useState(reduced);
  useEffect(() => {
    let mq: MediaQueryList;
    try {
      mq = matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      return;
    }
    const on = () => setStill(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return still;
}

/** A small shape per kind, so marks differ by shape as well as colour. */
function Mark({ kind, x, y, now }: { kind: MarkKind; x: number; y: number; now?: boolean }) {
  const cls = `tl-m tl-${kind}${now ? " now" : ""}`;
  switch (kind) {
    case "notify":
      return <path class={cls} d={`M${x} ${y - 5.5}L${x + 5.5} ${y}L${x} ${y + 5.5}L${x - 5.5} ${y}Z`} />;
    case "send":
      return <path class={cls} d={`M${x - 5} ${y + 4.5}L${x} ${y - 5}L${x + 5} ${y + 4.5}Z`} />;
    case "lost":
    case "missed":
      return (
        <path
          class={cls}
          d={`M${x - 4.5} ${y - 4.5}L${x + 4.5} ${y + 4.5}M${x + 4.5} ${y - 4.5}L${x - 4.5} ${y + 4.5}`}
        />
      );
    case "get":
      return <rect class={cls} x={x - 4} y={y - 4} width={8} height={8} rx={1.5} />;
    default:
      return <circle class={cls} cx={x} cy={y} r={kind === "read" ? 3.6 : 4.5} />;
  }
}

function LegendIcon({ kind }: { kind: MarkKind | "truth" | "band" }) {
  return (
    <svg class="tl-li" viewBox="0 0 16 12" aria-hidden="true">
      {kind === "truth" ? (
        <path class="tl-truth" d="M1 8L5 4L9 7L15 3" />
      ) : kind === "band" ? (
        <rect class="tl-band" x="1" y="2" width="14" height="8" rx="2" />
      ) : (
        <Mark kind={kind} x={8} y={6} />
      )}
    </svg>
  );
}

export function Timeline(p: TimelineProps) {
  const still = useReducedMotion();
  const clipId = `tl-clip-${useId()}`;
  const frames = useMemo(
    () =>
      [...new Set([0, ...p.frames, p.duration])]
        .filter((t) => t >= 0 && t <= p.duration)
        .sort((a, b) => a - b),
    [p.frames, p.duration],
  );
  const last = frames.length - 1;
  const [index, setIndex] = useState(() => (still ? last : 0));
  const [playing, setPlaying] = useState(() => !still);

  // Start over whenever the record changes.
  useEffect(() => {
    setIndex(still ? last : 0);
    setPlaying(!still);
  }, [p.resetKey, still, last]);

  const delay = Math.min(400, Math.max(60, Math.round(6000 / frames.length)));
  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), delay);
    return () => clearTimeout(id);
  }, [playing, index, last, delay]);

  const at = frames[Math.min(index, last)] ?? 0;
  const said = p.describe(at);
  const step = (d: number) => {
    setPlaying(false);
    setIndex((i) => Math.max(0, Math.min(last, i + d)));
  };
  const toggle = () => {
    if (still) return;
    if (!playing && index >= last) setIndex(0);
    setPlaying((v) => !v);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "Home") step(-frames.length);
    else if (e.key === "End") step(frames.length);
    else if (e.key === " " || e.key === "k") toggle();
    else return;
    e.preventDefault();
  };

  const x = (t: number) => L + ((W - L - R) * t) / p.duration;
  const c = p.chart;
  const y = (v: number) => (c ? TOP + CH - ((v - c.min) / (c.max - c.min)) * CH : 0);
  const chartH = c ? TOP + CH + 8 : TOP;
  const lanes = p.lanes ?? [];
  const H = chartH + lanes.length * LANE + AXIS;
  const axisY = H - AXIS;
  const minuteStep = p.duration > 300 ? 120 : 60;
  const xTicks: number[] = [];
  for (let t = 0; t <= p.duration; t += minuteStep) xTicks.push(t);

  return (
    <div class="tl" data-frame={index} data-last={last} data-playing={String(playing)}>
      <div
        class="tl-fig"
        role="slider"
        tabIndex={0}
        aria-label={`${p.label}（左右の矢印キーでコマ送り、スペースキーで再生と一時停止）`}
        aria-valuemin={0}
        aria-valuemax={p.duration}
        aria-valuenow={at}
        aria-valuetext={said}
        onKeyDown={onKey}
      >
        <svg viewBox={`0 0 ${W} ${H}`} class="tl-svg" aria-hidden="true">
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={x(at) + 0.5} height={H} />
            </clipPath>
          </defs>
          {(p.spans ?? []).map((s) => (
            <g key={`${s.t0}-${s.label}`} class={`tl-span ${s.tone}`}>
              <rect x={x(s.t0)} y={TOP - 2} width={Math.max(2, x(s.t1) - x(s.t0))} height={axisY - TOP + 2} />
              <text
                x={Math.min(x(s.t0) + 2, W - R - 2)}
                y={TOP - 5}
                text-anchor={x(s.t0) > W - 90 ? "end" : "start"}
              >
                {s.label}
              </text>
            </g>
          ))}
          {c && (
            <g class="tl-chart">
              {c.ticks.map((v) => (
                <g key={v}>
                  <line class="tl-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
                  <text class="tl-ytick" x={L - 4} y={y(v) + 3.5} text-anchor="end">
                    {v.toFixed(1)}
                  </text>
                </g>
              ))}
              <g clip-path={`url(#${clipId})`}>
                {(c.bands ?? []).map((b) => (
                  <rect
                    key={`${b.t0}-${b.lo}`}
                    class="tl-band"
                    x={x(b.t0)}
                    y={y(b.hi)}
                    width={Math.max(0.5, x(b.t1) - x(b.t0))}
                    height={Math.max(0.5, y(b.lo) - y(b.hi))}
                  />
                ))}
                <polyline class="tl-truth" points={c.truth.map(([t, v]) => `${x(t)},${y(v)}`).join(" ")} />
              </g>
              {c.points
                .filter((q) => q.t <= at)
                .map((q) => (
                  <Mark key={`${q.kind}-${q.t}`} kind={q.kind} x={x(q.t)} y={y(q.v)} now={q.t === at} />
                ))}
            </g>
          )}
          {lanes.map((ln, i) => {
            const top = chartH + i * LANE;
            const mid = top + 25;
            return (
              <g key={ln.label} class="tl-lane">
                <line class="tl-grid" x1={L} x2={W - R} y1={mid} y2={mid} />
                <text class="tl-lab" x={L} y={top + 10}>
                  {ln.label}
                </text>
                {ln.marks
                  .filter((m) => m.t <= at)
                  .map((m) => (
                    <g key={`${m.kind}-${m.t}`}>
                      <Mark kind={m.kind} x={x(m.t)} y={mid} now={m.t === at} />
                      {m.label && (
                        <text class="tl-ml" x={x(m.t)} y={mid + 16} text-anchor="middle">
                          {m.label}
                        </text>
                      )}
                    </g>
                  ))}
              </g>
            );
          })}
          <line class="tl-axis" x1={L} x2={W - R} y1={axisY} y2={axisY} />
          {xTicks.map((t) => (
            <text key={t} class="tl-xtick" x={x(t)} y={axisY + 13} text-anchor="middle">
              {t === 0 ? "0" : `${t / 60}分`}
            </text>
          ))}
          <line class="tl-head" x1={x(at)} x2={x(at)} y1={TOP - 2} y2={axisY} />
        </svg>
      </div>
      {p.legend && (
        <ul class="tl-legend" aria-label="凡例">
          {p.legend.map((g) => (
            <li key={g.label}>
              <LegendIcon kind={g.kind} />
              {g.label}
            </li>
          ))}
        </ul>
      )}
      <div class="tl-ctl">
        <button type="button" class="tl-btn" aria-label="最初へ" onClick={() => step(-frames.length)}>
          <Icon name="first_page" />
        </button>
        <button type="button" class="tl-btn" aria-label="1コマ戻る" onClick={() => step(-1)}>
          <Icon name="skip_previous-fill" />
        </button>
        {!still && (
          <button
            type="button"
            class="tl-btn play"
            aria-label={playing ? "一時停止" : "再生"}
            onClick={toggle}
          >
            <Icon name={playing ? "pause-fill" : "play_arrow-fill"} />
          </button>
        )}
        <button type="button" class="tl-btn" aria-label="1コマ進む" onClick={() => step(1)}>
          <Icon name="skip_next-fill" />
        </button>
        <span class="tl-time" data-testid="tl-time">
          {formatSeconds(at)} / {formatSeconds(p.duration)}
        </span>
      </div>
      <p class="tl-say" aria-live={playing ? "off" : "polite"} data-testid="tl-say">
        {said}
      </p>
      {still && (
        <p class="tl-still">
          動きを減らす設定のため、全体を止めて表示しています。コマ送りで1つずつ見られます。
        </p>
      )}
    </div>
  );
}
