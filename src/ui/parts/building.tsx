import type { VNode } from "preact";

/**
 * Building cutaway for the home screen (prototype C): rooftop air handler → 1F gateway →
 * outbox → 送信 → cloud 時系列DB. The five numbered points are the 5 区間; the line into an
 * opened point is solid and its label says 「開通」, the rest are dashed.
 * Drawn with a tiny oblique projection; every colour is a token from tokens.css.
 */

export const SEGMENT_LABELS = ["現場", "ゲートウェイ", "outbox", "送信", "時系列DB"] as const;

type Pt = [number, number];
type Proj = (x: number, y: number, z: number) => Pt;
type Kids = VNode[];

const f1 = (n: number) => Math.round(n * 10) / 10;
const pts = (arr: Pt[]) => arr.map((p) => `${f1(p[0])},${f1(p[1])}`).join(" ");
const makeP =
  (ox: number, oy: number, kx: number, kz: number): Proj =>
  (x, y, z) => [ox + x + z * kx, oy - y - z * kz];

function quad(
  k: Kids,
  P: Proj,
  corners: [number, number, number][],
  fill: string,
  extra: Record<string, string> = {},
) {
  k.push(
    <polygon
      points={pts(corners.map((c) => P(...c)))}
      style={{ fill: `var(--${fill})` }}
      stroke="var(--il-edge)"
      stroke-width=".5"
      stroke-linejoin="round"
      {...extra}
    />,
  );
}

function line(k: Kids, P: Proj, list: [number, number, number][], extra: Record<string, string>) {
  k.push(<polyline points={pts(list.map((c) => P(...c)))} fill="none" {...extra} />);
}

interface BoxOpts {
  t?: string;
  f?: string;
  s?: string;
  noTop?: boolean;
  noFront?: boolean;
  noSide?: boolean;
}
function box(
  k: Kids,
  P: Proj,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  m: string,
  o: BoxOpts = {},
) {
  const t = o.t ?? `${m}-t`;
  const f = o.f ?? `${m}-f`;
  const s = o.s ?? `${m}-s`;
  if (!o.noTop) {
    quad(
      k,
      P,
      [
        [x, y + h, z],
        [x + w, y + h, z],
        [x + w, y + h, z + d],
        [x, y + h, z + d],
      ],
      t,
    );
    line(
      k,
      P,
      [
        [x, y + h, z],
        [x + w, y + h, z],
        [x + w, y + h, z + d],
      ],
      { stroke: "var(--il-rim)", "stroke-width": ".8" },
    );
  }
  if (!o.noFront)
    quad(
      k,
      P,
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + h, z],
        [x, y + h, z],
      ],
      f,
    );
  if (!o.noSide)
    quad(
      k,
      P,
      [
        [x + w, y, z],
        [x + w, y, z + d],
        [x + w, y + h, z + d],
        [x + w, y + h, z],
      ],
      s,
    );
}

function pill(
  k: Kids,
  x: number,
  y: number,
  text: string,
  o: { anchor: "start" | "middle" | "end"; bold: boolean; color: string; stroke: string },
) {
  const fs = 12;
  // CJK glyphs are about 1em wide, ASCII about 0.6em.
  const len = [...text].reduce((n, ch) => n + (/[\x20-\x7e]/.test(ch) ? 0.6 : 0.98), 0);
  const w = len * fs + 12;
  const h = fs + 8;
  const ax = o.anchor === "end" ? x - w : o.anchor === "middle" ? x - w / 2 : x;
  k.push(
    <g>
      <rect
        x={f1(ax)}
        y={f1(y - h / 2)}
        width={f1(w)}
        height={h}
        rx={h / 2}
        style={{ fill: "var(--pill-bg)", stroke: o.stroke }}
        stroke-width="1"
      />
      <text
        x={f1(ax + w / 2)}
        y={f1(y + fs * 0.36)}
        text-anchor="middle"
        font-size={fs}
        font-weight={o.bold ? "700" : "500"}
        style={{ fill: o.color, fontFamily: "var(--f-body)" }}
      >
        {text}
      </text>
    </g>,
  );
}

interface AirAnchors {
  unit: Pt;
  supply: string;
  supplyLabel: Pt;
  ret: string;
  retLabel: Pt;
}

function scene(): { k: Kids; anchors: { S: Pt[]; paths: string[] }; air: AirAnchors } {
  const k: Kids = [];
  const P = makeP(64, 238, 0.5, 0.3);
  const W = 214;
  const D = 84;
  const FH = 44;
  const NF = 3;
  const TOP = NF * FH;
  quad(
    k,
    P,
    [
      [-70, 0, -30],
      [300, 0, -30],
      [300, 0, 150],
      [-70, 0, 150],
    ],
    "ground",
    { stroke: "none" },
  );
  quad(
    k,
    P,
    [
      [-70, 0, -30],
      [300, 0, -30],
      [300, 0, -24],
      [-70, 0, -24],
    ],
    "ground-2",
    { stroke: "none" },
  );
  const tree = (x: number, z: number, s: number) => {
    const [a, b] = P(x, 0, z);
    k.push(
      <rect
        x={f1(a - 1.5)}
        y={f1(b - 15 * s)}
        width={3}
        height={f1(15 * s)}
        style={{ fill: "var(--trunk)" }}
      />,
    );
    k.push(<circle cx={f1(a)} cy={f1(b - 23 * s)} r={f1(12 * s)} style={{ fill: "var(--tree-2)" }} />);
    k.push(<circle cx={f1(a - 3 * s)} cy={f1(b - 26 * s)} r={f1(8 * s)} style={{ fill: "var(--tree-1)" }} />);
  };
  tree(-40, 70, 1);
  tree(-26, 10, 0.8);
  quad(
    k,
    P,
    [
      [0, 0, D],
      [W, 0, D],
      [W, TOP, D],
      [0, TOP, D],
    ],
    "room-back",
  );
  quad(
    k,
    P,
    [
      [0, 0, 0],
      [0, 0, D],
      [0, TOP, D],
      [0, TOP, 0],
    ],
    "room-side",
  );
  const lit = [1, 0, 1, 1, 0, 1, 1, 0, 1];
  let li = 0;
  const led = (x: number, y: number, z: number, cls: string, delay: number) => {
    const [a, b] = P(x, y, z);
    k.push(
      <circle
        cx={f1(a)}
        cy={f1(b)}
        r={1.25}
        class={`bld-led ${cls}`}
        style={{ fill: "var(--led)", animationDelay: `${delay}s` }}
      />,
    );
  };
  for (let f = 0; f < NF; f++) {
    const y = f * FH + 6;
    box(k, P, 0, f * FH, 0, W, 6, D, "slab", { noSide: true });
    if (f > 0)
      for (let x = 14; x < W - 60; x += 34)
        quad(
          k,
          P,
          [
            [x, y + 12, D],
            [x + 22, y + 12, D],
            [x + 22, y + 32, D],
            [x, y + 32, D],
          ],
          lit[li++ % lit.length] ? "win-lit" : "win",
          { stroke: "var(--win-frame)", "stroke-width": "1" },
        );
    box(k, P, 172, y, 64, 18, FH - 6, 16, "metal");
    if (f === 0) {
      box(k, P, 110, y, 0, 3, FH - 6, D, "room-side", { t: "slab-t", f: "slab-f", s: "room-side" });
      box(k, P, 8, y, 60, 20, 34, 22, "panel");
      box(k, P, 28, y, 60, 20, 34, 22, "panel");
      for (let i = 0; i < 3; i++) led(12 + i * 6, y + 27, 60, i % 2 ? "b2" : "", i * 0.3);
      // gateway on a shelf + outbox drawer beside it
      box(k, P, 32, y + 14, 36, 74, 3, 24, "panel");
      box(k, P, 36, y + 17, 42, 20, 10, 14, "gw");
      for (let i = 0; i < 3; i++) led(39 + i * 5, y + 22, 42, i === 1 ? "b2" : "", i * 0.2);
      box(k, P, 84, y + 17, 42, 14, 10, 14, "gw");
      const [oa, ob] = P(86, y + 21, 42);
      k.push(
        <rect
          x={f1(oa)}
          y={f1(ob - 1.5)}
          width={8}
          height={2.4}
          rx={1}
          style={{ fill: "var(--signal-fill)" }}
        />,
      );
      // lobby: bench + plant
      box(k, P, 140, y, 18, 38, 7, 12, "desk");
      const [pa, pb] = P(196, y + 6, 24);
      k.push(<circle cx={f1(pa)} cy={f1(pb - 9)} r={8} style={{ fill: "var(--tree-2)" }} />);
      k.push(<circle cx={f1(pa - 2)} cy={f1(pb - 11)} r={5.5} style={{ fill: "var(--tree-1)" }} />);
      box(k, P, 191, y, 20, 11, 6, 8, "panel");
    } else {
      for (let x = 16; x < 150; x += 52) {
        box(k, P, x, y, 34, 36, 12, 20, "desk");
        box(k, P, x + 9, y + 12, 46, 16, 10, 2, "gw", { f: "screen" });
      }
    }
    // ceiling supply branch
    box(k, P, 10, y + FH - 15, 70, 162, 7, 12, "metal");
    for (let x = 30; x < 160; x += 46)
      quad(
        k,
        P,
        [
          [x, y + FH - 15, 70],
          [x + 10, y + FH - 15, 70],
          [x + 10, y + FH - 15, 82],
          [x, y + FH - 15, 82],
        ],
        "steel-f",
      );
  }
  // roof slab + parapet
  box(k, P, 0, TOP, 0, W, 6, D, "slab", { noSide: true });
  box(k, P, 0, TOP + 6, 0, W, 5, 3, "slab");
  // exterior right wall with windows
  quad(
    k,
    P,
    [
      [W, 0, 0],
      [W, 0, D],
      [W, TOP + 11, D],
      [W, TOP + 11, 0],
    ],
    "wall-s",
  );
  for (let f = 0; f < NF; f++)
    for (let z = 10; z < D - 10; z += 26)
      quad(
        k,
        P,
        [
          [W, f * FH + 16, z],
          [W, f * FH + 16, z + 16],
          [W, f * FH + 36, z + 16],
          [W, f * FH + 36, z],
        ],
        (f + z) % 3 ? "win" : "win-lit",
        { stroke: "var(--win-frame)", "stroke-width": "1" },
      );
  for (let f = 0; f <= NF; f++)
    quad(
      k,
      P,
      [
        [0, f * FH, 0],
        [W, f * FH, 0],
        [W, f * FH + 6, 0],
        [0, f * FH + 6, 0],
      ],
      "slab-f",
    );
  quad(
    k,
    P,
    [
      [0, 0, 0],
      [4, 0, 0],
      [4, TOP + 11, 0],
      [0, TOP + 11, 0],
    ],
    "slab-f",
  );
  quad(
    k,
    P,
    [
      [W - 4, 0, 0],
      [W, 0, 0],
      [W, TOP + 11, 0],
      [W - 4, TOP + 11, 0],
    ],
    "slab-f",
  );
  // rooftop air handler: louvred intake, access doors, fan hood, ducts into the shaft
  const R = TOP + 6;
  box(k, P, 18, R, 22, 120, 4, 46, "steel");
  box(k, P, 20, R + 4, 24, 116, 32, 42, "metal");
  quad(
    k,
    P,
    [
      [26, R + 9, 24],
      [62, R + 9, 24],
      [62, R + 32, 24],
      [26, R + 32, 24],
    ],
    "steel-f",
  );
  for (let yy = R + 11; yy < R + 31; yy += 3.2)
    quad(
      k,
      P,
      [
        [27, yy + 1.6, 24],
        [61, yy + 1.6, 24],
        [61, yy, 21],
        [27, yy, 21],
      ],
      "metal-t",
      { "stroke-width": ".3" },
    );
  for (const dx of [70, 96]) {
    quad(
      k,
      P,
      [
        [dx, R + 8, 24],
        [dx + 22, R + 8, 24],
        [dx + 22, R + 33, 24],
        [dx, R + 33, 24],
      ],
      "metal-f",
      { stroke: "var(--metal-s)", "stroke-width": ".8" },
    );
    const [ha, hb] = P(dx + 18, R + 20, 24);
    k.push(
      <rect x={f1(ha)} y={f1(hb - 3)} width={1.8} height={6} rx={0.9} style={{ fill: "var(--steel-f)" }} />,
    );
  }
  const [hx, hy] = P(112, R + 36, 45);
  k.push(<ellipse cx={f1(hx)} cy={f1(hy)} rx={14} ry={6} style={{ fill: "var(--steel-f)" }} />);
  k.push(<ellipse cx={f1(hx)} cy={f1(hy - 2)} rx={11} ry={4.4} style={{ fill: "var(--metal-s)" }} />);
  for (let i = -2; i <= 2; i++)
    k.push(
      <line
        x1={f1(hx + i * 4)}
        y1={f1(hy - 5.6)}
        x2={f1(hx + i * 4)}
        y2={f1(hy + 1.6)}
        stroke="var(--steel-f)"
        stroke-width=".7"
      />,
    );
  box(k, P, 136, R + 8, 50, 44, 12, 12, "metal");
  box(k, P, 136, R + 22, 36, 48, 10, 10, "metal");
  box(k, P, 172, R - 6, 64, 18, 36, 16, "metal");
  box(k, P, 54, R + 36, 50, 14, 10, 12, "metal");
  const [sx, sy] = P(60, R + 26, 24);
  k.push(
    <rect
      x={f1(sx - 3)}
      y={f1(sy - 3)}
      width={6}
      height={5}
      rx={1.2}
      style={{ fill: "var(--sensor-t)" }}
      stroke="var(--il-edge)"
      stroke-width=".5"
    />,
  );

  // cloud + time-series DB
  k.push(
    <g transform="translate(318 34)">
      <path
        d="M22 66 C4 66 0 46 16 40 C14 20 40 12 50 26 C58 8 92 8 98 30 C118 26 128 46 116 58 C124 66 116 74 104 74 L28 74 C22 74 22 70 22 66 Z"
        fill="url(#bldCloud)"
        stroke="var(--cloud-edge)"
        stroke-width="1"
      />
      {(["t", "f", "s"] as const).map((m, i) => (
        <rect
          key={m}
          x={38}
          y={36 + i * 8}
          width={24}
          height={7}
          rx={3.5}
          style={{ fill: `var(--metal-${m})` }}
          stroke="var(--il-edge)"
          stroke-width=".5"
        />
      ))}
      <polyline
        points="70,60 76,52 82,56 88,44 94,48 100,40"
        fill="none"
        stroke="var(--air-cool)"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </g>,
  );

  // the route: S1 sensor → S2 gateway → S3 outbox → S4 送信 → S5 時系列DB
  const S1: Pt = [sx, sy];
  const S2 = P(46, 26, 42);
  const S3 = P(91, 26, 42);
  const S4: Pt = [394, 172];
  const S5: Pt = [368, 82];
  const [r1x, r1y] = P(180, R + 4, 72);
  const [r2x, r2y] = P(180, 38, 72);
  const [r3x, r3y] = P(80, 38, 50);
  const [ex, ey] = P(W + 2, 14, 42);
  const paths = [
    `M${f1(S1[0])} ${f1(S1[1])} L${f1(r1x)} ${f1(r1y)} L${f1(r2x)} ${f1(r2y)} L${f1(r3x)} ${f1(r3y)} L${f1(S2[0])} ${f1(S2[1])}`,
    `M${f1(S2[0])} ${f1(S2[1])} L${f1(S3[0])} ${f1(S3[1])}`,
    `M${f1(S3[0])} ${f1(S3[1])} L${f1(ex)} ${f1(ey)} C ${f1(ex + 36)} ${f1(ey - 8)}, ${S4[0] - 6} ${S4[1] + 30}, ${S4[0]} ${S4[1]}`,
    `M${S4[0]} ${S4[1]} C ${S4[0] + 4} ${S4[1] - 40}, ${S5[0] + 14} ${S5[1] + 40}, ${S5[0]} ${S5[1] + 14}`,
  ];
  // air (BuildingAir, U0): supply from the rooftop unit down the shaft into the top floor,
  // return air from that floor back up into the unit
  const p = (x: number, y: number, z: number) => P(x, y, z).map(f1).join(" ");
  const air = {
    unit: P(78, R + 36, 45),
    supply: `M${p(150, R + 14, 56)} L${p(181, R - 10, 72)} L${p(181, 120, 76)} L${p(46, 120, 76)}`,
    supplyLabel: P(120, 120, 76),
    ret: `M${p(34, 98, 22)} C ${p(28, 116, 22)}, ${p(34, R + 4, 22)}, ${p(40, R + 12, 22)}`,
    retLabel: P(30, 104, 22),
  };
  return { k, anchors: { S: [S1, S2, S3, S4, [S5[0], S5[1] + 14]], paths }, air };
}

// The building itself never changes, so build it once.
let cached: ReturnType<typeof scene> | null = null;

const PIN_LABEL = [
  { lx: -12, ly: -18, anchor: "end" },
  { lx: -13, ly: 0, anchor: "end" },
  { lx: 13, ly: 0, anchor: "start" },
  { lx: 0, ly: 22, anchor: "middle" },
  { lx: 0, ly: -62, anchor: "middle" },
] as const;

interface Props {
  /** opened[i] is true when 区間 i+1 is 開通. Length 5. */
  opened: readonly boolean[];
  /** 1-based number of the 区間 being worked on now, or null (all done / nothing to do). */
  current: number | null;
  /** One sentence read by screen readers instead of the picture. */
  summary: string;
}

export function BuildingCutaway({ opened, current, summary }: Props) {
  cached ??= scene();
  const { k, anchors } = cached;
  const labels: Kids = [];
  anchors.S.forEach((p, i) => {
    const n = i + 1;
    const done = Boolean(opened[i]);
    const now = !done && current === n;
    const pl = PIN_LABEL[i] as (typeof PIN_LABEL)[number];
    const lab = SEGMENT_LABELS[i] as string;
    pill(labels, p[0] + pl.lx, p[1] + pl.ly, done ? `${lab}・開通` : lab, {
      anchor: pl.anchor,
      bold: done || now,
      color: now ? "var(--accent)" : done ? "var(--ink)" : "var(--ink-2)",
      stroke: now ? "var(--accent)" : "var(--line)",
    });
  });
  return (
    <div class="bld">
      <p class="vh">{summary}</p>
      <svg viewBox="-6 6 454 246" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="bldCloud" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--cloud-1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cloud-2)" }} />
          </linearGradient>
          <filter id="bldSoft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" />
          </filter>
        </defs>
        <g>{k}</g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          {anchors.paths.map((d, i) => {
            const to = i + 1; // this path leads into pin i+2 (index i+1)
            const done = Boolean(opened[to]);
            const now = !done && current === to + 1;
            if (done)
              return (
                <g key={d} data-seg={to + 1} data-open="true">
                  <path d={d} stroke="var(--accent)" stroke-width="6" opacity=".22" filter="url(#bldSoft)" />
                  <path d={d} stroke="var(--accent)" stroke-width="2.6" />
                </g>
              );
            return (
              <path
                key={d}
                d={d}
                data-seg={to + 1}
                data-open="false"
                class={now ? "bld-now" : undefined}
                stroke={now ? "var(--accent)" : "var(--path-off)"}
                stroke-width={now ? "2.4" : "2"}
                stroke-dasharray={now ? "5 6" : "2 5"}
              />
            );
          })}
        </g>
        {anchors.S.map((p, i) => {
          const n = i + 1;
          const done = Boolean(opened[i]);
          const now = !done && current === n;
          return (
            <g key={n} transform={`translate(${f1(p[0])} ${f1(p[1])})`}>
              {now ? <circle r={12} class="bld-ring" style={{ stroke: "var(--accent)" }} /> : null}
              <circle
                r={8.5}
                style={{
                  fill: done ? "var(--accent-fill)" : "var(--pin-off-bg)",
                  stroke: done || now ? "var(--accent)" : "var(--path-off)",
                }}
                stroke-width="1.8"
              />
              {done ? (
                <path
                  d="M-3.8 .2 L-1.2 2.8 L4 -2.6"
                  fill="none"
                  style={{ stroke: "var(--accent-ink)" }}
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              ) : (
                <text
                  y={3.6}
                  text-anchor="middle"
                  font-size="10"
                  font-weight="700"
                  style={{ fill: now ? "var(--accent)" : "var(--muted)", fontFamily: "var(--f-body)" }}
                >
                  {n}
                </text>
              )}
            </g>
          );
        })}
        {labels}
      </svg>
    </div>
  );
}

/**
 * The same building for U0: no route, only where the air goes. Supply air (blue, solid)
 * runs from the rooftop 空調機 into the top floor; 還気 (orange, dashed) comes back up.
 * Line style and labels carry the difference, not colour alone.
 */
export function BuildingAir({
  summary,
  unitLabel,
  returnLabel,
}: {
  summary: string;
  unitLabel: string;
  returnLabel: string;
}) {
  cached ??= scene();
  const { k, air } = cached;
  const labels: Kids = [];
  pill(labels, air.unit[0], air.unit[1] - 24, unitLabel, {
    anchor: "middle",
    bold: true,
    color: "var(--accent)",
    stroke: "var(--accent)",
  });
  pill(labels, air.retLabel[0] - 8, air.retLabel[1], returnLabel, {
    anchor: "end",
    bold: true,
    color: "var(--ink)",
    stroke: "var(--air-warm)",
  });
  pill(labels, air.supplyLabel[0], air.supplyLabel[1] + 16, "各部屋へ", {
    anchor: "middle",
    bold: false,
    color: "var(--ink-2)",
    stroke: "var(--air-cool)",
  });
  const head = (id: string, color: string) => (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="6"
      refY="5"
      markerWidth="4"
      markerHeight="4"
      orient="auto-start-reverse"
    >
      <path d="M0 0 L10 5 L0 10 Z" style={{ fill: color }} />
    </marker>
  );
  return (
    <div class="bld bld-air">
      <p class="vh">{summary}</p>
      <svg viewBox="-6 6 454 246" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="bldCloud" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--cloud-1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cloud-2)" }} />
          </linearGradient>
          {head("bldAirCool", "var(--air-cool)")}
          {head("bldAirWarm", "var(--air-warm)")}
        </defs>
        <g>{k}</g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path d={air.supply} stroke="var(--air-cool)" stroke-width="3" marker-end="url(#bldAirCool)" />
          <path
            d={air.ret}
            stroke="var(--air-warm)"
            stroke-width="3"
            stroke-dasharray="6 5"
            marker-end="url(#bldAirWarm)"
          />
        </g>
        {labels}
      </svg>
    </div>
  );
}
