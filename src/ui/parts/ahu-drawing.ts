import {
  arrowDefs,
  box,
  el,
  f1,
  line,
  makeP,
  type Point,
  pts,
  quad,
  root,
  type SvgNode,
  serialiseChildren,
  shadowDefs,
  smooth,
  text,
} from "./ahu-iso";

/** viewBoxes: the whole unit, or a close-up of the return-air sensor. */
export const AHU_VIEWS = { full: "-60 -6 500 254", sensor: "-30 8 262 112" } as const;
export type AhuView = keyof typeof AHU_VIEWS;

/**
 * Air handling unit AHU-1, front panel removed: outside-air damper, filter, cooling coil,
 * belt-driven centrifugal fan, supply duct, and the return-air duct with its temperature
 * sensor (RA-T) wired down to the controller. Returns SVG inner markup.
 */
export function drawAhu(): string {
  const svg = root();
  const defs = el("defs", {}, svg);
  shadowDefs(defs, "ahuShadow", 0.26);
  arrowDefs(defs, "arW", "air-warm");
  arrowDefs(defs, "arC", "air-cool");
  const P = makeP(30, 214);
  const g = el("g", {}, svg);
  el("ellipse", { cx: 215, cy: 220, rx: 240, ry: 20, fill: "url(#ahuShadow)" }, g);
  // skid
  box(g, P, -4, -10, -2, 308, 10, 68, "steel");
  // interior shell (front panel removed)
  quad(
    g,
    P,
    [
      [0, 0, 64],
      [300, 0, 64],
      [300, 112, 64],
      [0, 112, 64],
    ],
    "int-back",
  );
  quad(
    g,
    P,
    [
      [0, 0, 0],
      [300, 0, 0],
      [300, 0, 64],
      [0, 0, 64],
    ],
    "int-floor",
  );
  quad(
    g,
    P,
    [
      [0, 0, 0],
      [0, 0, 64],
      [0, 112, 64],
      [0, 112, 0],
    ],
    "int-side",
  );
  quad(
    g,
    P,
    [
      [0, 0, 64],
      [300, 0, 64],
      [300, 112, 64],
      [0, 112, 64],
    ],
    "duct-air",
    { stroke: "none" },
  );
  for (const sx of [74, 120, 178, 240])
    line(
      g,
      P,
      [
        [sx, 2, 64],
        [sx, 110, 64],
      ],
      { stroke: "var(--il-edge)", "stroke-width": ".8" },
    );
  // outside-air damper blades
  for (let y = 18; y <= 96; y += 13)
    quad(
      g,
      P,
      [
        [0, y, 6],
        [0, y, 58],
        [10, y - 6, 58],
        [10, y - 6, 6],
      ],
      "metal-t",
    );
  line(
    g,
    P,
    [
      [6, 14, 4],
      [6, 100, 4],
    ],
    { stroke: "var(--steel-f)", "stroke-width": "1.6" },
  );
  // streamlines: warm (return + outside air) -> filter -> coil, cool after the coil
  const stream = (parent: SvgNode, d: string, c: "w" | "c", arrow: boolean, i: number) => {
    el(
      "path",
      { d, class: `sb ${c}`, ...(arrow ? { "marker-end": `url(#${c === "w" ? "arW" : "arC"})` } : {}) },
      parent,
    );
    el("path", { d, class: `stream ${c}`, style: `animation-delay:-${(i * 0.37).toFixed(2)}s` }, parent);
  };
  const lanesA: Point[][] = [
    [P(-40, 167, 32), P(20, 167, 32), P(39, 140, 32), P(42, 104, 32), P(60, 82, 34), P(74, 78, 34)],
    [P(-40, 160, 22), P(10, 160, 22), P(32, 130, 22), P(34, 100, 22), P(52, 66, 26), P(74, 60, 26)],
    [P(-34, 38, 34), P(-6, 38, 34), P(36, 40, 34), P(74, 38, 34)],
  ];
  const lanesB: Point[][] = [
    [P(76, 78, 34), P(104, 76, 34), P(128, 74, 34)],
    [P(76, 60, 26), P(100, 58, 26), P(128, 56, 26)],
    [P(76, 38, 34), P(100, 38, 34), P(128, 38, 34)],
  ];
  lanesA.forEach((L, i) => {
    stream(g, smooth(L), "w", true, i);
  });
  // filter bank (pleated)
  box(g, P, 80, 2, 1, 8, 106, 62, "filter", { noSide: true });
  for (let i = 0; i < 14; i++) {
    const z0 = 2 + (60 / 14) * i;
    const z1 = z0 + 60 / 14;
    quad(
      g,
      P,
      [
        [88, 6, z0],
        [88, 6, z1],
        [88, 104, z1],
        [88, 104, z0],
      ],
      i % 2 ? "filter-a" : "filter-b",
      {
        stroke: "none",
      },
    );
  }
  quad(
    g,
    P,
    [
      [88, 2, 1],
      [88, 2, 63],
      [88, 108, 63],
      [88, 108, 1],
    ],
    "filter-f",
    {
      style: "fill:none",
      stroke: "var(--filter-f)",
      "stroke-width": "2.4",
    },
  );
  lanesB.forEach((L, i) => {
    stream(g, smooth(L), "w", false, i);
  });
  // cooling coil + drain pan
  box(g, P, 124, 0, 0, 36, 6, 64, "pan");
  box(g, P, 132, 8, 2, 18, 100, 60, "coil", { noSide: true });
  quad(
    g,
    P,
    [
      [150, 8, 2],
      [150, 8, 62],
      [150, 108, 62],
      [150, 108, 2],
    ],
    "coil-s",
  );
  const fins = el("g", { stroke: "var(--fin)", "stroke-width": ".7" }, g);
  for (let z = 4; z < 62; z += 2.2)
    line(
      fins,
      P,
      [
        [150, 10, z],
        [150, 106, z],
      ],
      {},
    );
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 4; col++) {
      const [cx, cy] = P(150, 18 + row * 14, 9 + col * 15 + (row % 2) * 7);
      el("ellipse", { cx: f1(cx), cy: f1(cy), rx: 1.2, ry: 1.8, fill: "var(--copper)" }, g);
    }
  box(g, P, 134, 14, -6, 6, 90, 6, "copper", { t: "copper-hi", f: "copper", s: "copper" });
  const pipe = (pl: [number, number, number][], c: string) => {
    const common = { "stroke-linecap": "round", "stroke-linejoin": "round" };
    line(g, P, pl, { stroke: "var(--pipe-ins)", "stroke-width": "7", ...common });
    line(g, P, pl, { stroke: `var(--${c})`, "stroke-width": "3", ...common });
  };
  pipe(
    [
      [137, 22, -6],
      [137, 22, -22],
      [137, -10, -22],
    ],
    "pipe",
  );
  pipe(
    [
      [137, 94, -6],
      [137, 94, -30],
      [137, -10, -30],
    ],
    "air-warm",
  );
  // centrifugal fan (housed, belt-driven)
  const [cx, cy] = P(246, 58, 22);
  const BK: Point = [12.5, -8.2];
  const hp = (ox: number, oy: number) => {
    let d = "";
    for (let a = -60; a <= 270; a += 6) {
      const r = 30 + (14 * (a + 60)) / 330;
      const t = (a * Math.PI) / 180;
      d += `${d ? " L" : "M"}${f1(cx + ox + r * Math.cos(t))} ${f1(cy + oy + r * Math.sin(t))}`;
    }
    return `${d} L${f1(cx + ox + 52)} ${f1(cy + oy - 44)} L${f1(cx + ox + 52)} ${f1(cy + oy - 24)} L${f1(cx + ox + 15)} ${f1(cy + oy - 26)} Z`;
  };
  el(
    "path",
    { d: hp(BK[0], BK[1]), style: "fill:var(--steel-s)", stroke: "var(--il-edge)", "stroke-width": ".6" },
    g,
  );
  el(
    "polygon",
    {
      points: pts([
        [cx, cy - 44],
        [cx + 52, cy - 44],
        [cx + 52 + BK[0], cy - 44 + BK[1]],
        [cx + BK[0], cy - 44 + BK[1]],
      ]),
      style: "fill:var(--metal-t)",
      stroke: "var(--il-edge)",
      "stroke-width": ".5",
    },
    g,
  );
  const coolIn: Point[][] = [
    [P(152, 78, 34), P(180, 76, 32), [cx - 47, cy - 14]],
    [P(152, 56, 26), P(182, 56, 26), [cx - 48, cy + 1]],
    [P(152, 36, 34), P(180, 36, 32), [cx - 47, cy + 16]],
  ];
  coolIn.forEach((L, i) => {
    stream(g, smooth(L), "c", true, i);
  });
  el(
    "path",
    {
      d: hp(0, 0),
      style: "fill:var(--metal-f)",
      stroke: "var(--fan-ring)",
      "stroke-width": "1.1",
      "stroke-linejoin": "round",
    },
    g,
  );
  el(
    "path",
    {
      d: hp(0, 0),
      fill: "none",
      stroke: "var(--il-rim)",
      "stroke-width": ".8",
      transform: "translate(-.6 -.6)",
    },
    g,
  );
  // inlet + wheel
  el(
    "circle",
    {
      cx: f1(cx),
      cy: f1(cy),
      r: 22,
      style: "fill:var(--int-side)",
      stroke: "var(--metal-t)",
      "stroke-width": "2.6",
    },
    g,
  );
  const wheel = el("g", { class: "spin" }, g);
  el("circle", { cx: f1(cx), cy: f1(cy), r: 20, style: "fill:var(--steel-f)" }, wheel);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const b = a + 0.34;
    const x1 = cx + 11 * Math.cos(a);
    const y1 = cy + 11 * Math.sin(a);
    const x2 = cx + 19 * Math.cos(b);
    const y2 = cy + 19 * Math.sin(b);
    const mx = cx + 16 * Math.cos(a + 0.05);
    const my = cy + 16 * Math.sin(a + 0.05);
    el(
      "path",
      {
        d: `M${f1(x1)} ${f1(y1)} Q${f1(mx)} ${f1(my)} ${f1(x2)} ${f1(y2)}`,
        fill: "none",
        stroke: "var(--fan-blade)",
        "stroke-width": "1.7",
        "stroke-linecap": "round",
      },
      wheel,
    );
  }
  el(
    "circle",
    {
      cx: f1(cx),
      cy: f1(cy),
      r: 6,
      style: "fill:var(--steel-t)",
      stroke: "var(--fan-ring)",
      "stroke-width": ".8",
    },
    wheel,
  );
  el(
    "rect",
    { x: f1(cx - 1.2), y: f1(cy - 9), width: 2.4, height: 6, rx: 1, style: "fill:var(--fan-ring)" },
    wheel,
  );
  // motor, base, pulleys and belt
  box(g, P, 268, 0, 0, 30, 4, 28, "steel");
  const M = P(283, 15, 6);
  const MB: Point = [M[0] + 10.4, M[1] - 6.8];
  const tang = (a: Point, b: Point, r1: number, r2: number, s: number): [Point, Point] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy);
    const vx = dx / d;
    const vy = dy / d;
    const c = (r1 - r2) / d;
    const h = Math.sqrt(1 - c * c);
    const nx = vx * c - s * h * vy;
    const ny = vy * c + s * h * vx;
    return [
      [a[0] + r1 * nx, a[1] + r1 * ny],
      [b[0] + r2 * nx, b[1] + r2 * ny],
    ];
  };
  const mt = tang(M, MB, 11, 11, 1);
  const mb2 = tang(M, MB, 11, 11, -1);
  el(
    "polygon",
    {
      points: pts([mt[0], mt[1], mb2[1], mb2[0]]),
      style: "fill:var(--motor-t)",
      stroke: "var(--il-edge)",
      "stroke-width": ".5",
    },
    g,
  );
  el("circle", { cx: f1(MB[0]), cy: f1(MB[1]), r: 11, style: "fill:var(--motor-s)" }, g);
  el(
    "circle",
    {
      cx: f1(M[0]),
      cy: f1(M[1]),
      r: 11,
      style: "fill:var(--motor-f)",
      stroke: "var(--il-edge)",
      "stroke-width": ".6",
    },
    g,
  );
  for (let k = -2; k <= 2; k++)
    el(
      "line",
      {
        x1: f1(M[0] - 8),
        y1: f1(M[1] + k * 3.6),
        x2: f1(M[0] + 8),
        y2: f1(M[1] + k * 3.6),
        stroke: "var(--motor-s)",
        "stroke-width": "1",
      },
      g,
    );
  const FP = P(246, 58, 6);
  const MP = M;
  const t1 = tang(FP, MP, 7, 4.6, 1);
  const t2 = tang(FP, MP, 7, 4.6, -1);
  el(
    "path",
    {
      d: `M${f1(t1[0][0])} ${f1(t1[0][1])} L${f1(t1[1][0])} ${f1(t1[1][1])} M${f1(t2[0][0])} ${f1(t2[0][1])} L${f1(t2[1][0])} ${f1(t2[1][1])}`,
      stroke: "var(--cable)",
      "stroke-width": "2",
      "stroke-linecap": "round",
    },
    g,
  );
  el(
    "circle",
    {
      cx: f1(FP[0]),
      cy: f1(FP[1]),
      r: 7,
      style: "fill:var(--steel-t)",
      stroke: "var(--cable)",
      "stroke-width": "2",
    },
    g,
  );
  el("circle", { cx: f1(FP[0]), cy: f1(FP[1]), r: 2, style: "fill:var(--fan-ring)" }, g);
  el(
    "circle",
    {
      cx: f1(MP[0]),
      cy: f1(MP[1]),
      r: 4.6,
      style: "fill:var(--steel-t)",
      stroke: "var(--cable)",
      "stroke-width": "2",
    },
    g,
  );
  // casing: top panel, right end, front frame
  quad(
    g,
    P,
    [
      [0, 112, 0],
      [300, 112, 0],
      [300, 112, 64],
      [0, 112, 64],
    ],
    "metal-t",
  );
  line(
    g,
    P,
    [
      [0, 112, 0],
      [300, 112, 0],
    ],
    { stroke: "var(--il-rim)", "stroke-width": "1" },
  );
  for (const sx of [74, 120, 178, 240])
    line(
      g,
      P,
      [
        [sx, 112, 1],
        [sx, 112, 63],
      ],
      { stroke: "var(--il-edge)", "stroke-width": ".8" },
    );
  quad(
    g,
    P,
    [
      [300, 0, 0],
      [300, 0, 64],
      [300, 112, 64],
      [300, 112, 0],
    ],
    "metal-s",
  );
  quad(
    g,
    P,
    [
      [300, 60, 10],
      [300, 60, 54],
      [300, 104, 54],
      [300, 104, 10],
    ],
    "int-back",
  );
  quad(
    g,
    P,
    [
      [0, 104, 0],
      [300, 104, 0],
      [300, 112, 0],
      [0, 112, 0],
    ],
    "metal-f",
  );
  quad(
    g,
    P,
    [
      [0, 104, 0],
      [300, 104, 0],
      [300, 106, 0],
      [0, 106, 0],
    ],
    "insul",
    { stroke: "none" },
  );
  quad(
    g,
    P,
    [
      [0, 0, 0],
      [300, 0, 0],
      [300, 6, 0],
      [0, 6, 0],
    ],
    "metal-f",
  );
  for (const [px, pw] of [
    [0, 6],
    [294, 6],
    [114, 5],
    [172, 5],
  ] as const)
    quad(
      g,
      P,
      [
        [px, 0, 0],
        [px + pw, 0, 0],
        [px + pw, 112, 0],
        [px, 112, 0],
      ],
      "metal-f",
    );
  quad(
    g,
    P,
    [
      [6, 6, 0],
      [7.5, 6, 0],
      [7.5, 104, 0],
      [6, 104, 0],
    ],
    "insul",
    { stroke: "none" },
  );
  quad(
    g,
    P,
    [
      [292.5, 6, 0],
      [294, 6, 0],
      [294, 104, 0],
      [292.5, 104, 0],
    ],
    "insul",
    { stroke: "none" },
  );
  quad(
    g,
    P,
    [
      [252, 92, 0],
      [286, 92, 0],
      [286, 101, 0],
      [252, 101, 0],
    ],
    "steel-f",
    { stroke: "none" },
  );
  const [nx, ny] = P(255, 93.8, 0);
  text(g, nx, ny, "AHU-1", {
    "font-size": "6.5",
    "font-family": "JetBrains Mono, monospace",
    "font-weight": "700",
    style: "fill:var(--metal-t)",
  });
  // supply duct (cutaway) + discharge streamlines
  quad(
    g,
    P,
    [
      [300, 62, 52],
      [372, 62, 52],
      [372, 102, 52],
      [300, 102, 52],
    ],
    "int-back",
  );
  quad(
    g,
    P,
    [
      [300, 62, 12],
      [372, 62, 12],
      [372, 62, 52],
      [300, 62, 52],
    ],
    "int-floor",
  );
  quad(
    g,
    P,
    [
      [300, 62, 52],
      [372, 62, 52],
      [372, 102, 52],
      [300, 102, 52],
    ],
    "duct-air",
    { stroke: "none" },
  );
  const discharge: Point[][] = [
    [[cx + 40, cy - 38], P(320, 92, 28), P(352, 90, 30), P(386, 90, 30)],
    [[cx + 42, cy - 29], P(322, 76, 30), P(354, 76, 32), P(386, 76, 32)],
  ];
  discharge.forEach((L, i) => {
    stream(g, smooth(L), "c", true, i);
  });
  quad(
    g,
    P,
    [
      [300, 102, 12],
      [372, 102, 12],
      [372, 102, 52],
      [300, 102, 52],
    ],
    "metal-t",
  );
  line(
    g,
    P,
    [
      [300, 102, 12],
      [372, 102, 12],
    ],
    { stroke: "var(--il-rim)", "stroke-width": "1" },
  );
  quad(
    g,
    P,
    [
      [300, 62, 12],
      [372, 62, 12],
      [372, 66, 12],
      [300, 66, 12],
    ],
    "metal-f",
  );
  quad(
    g,
    P,
    [
      [372, 62, 12],
      [372, 62, 52],
      [372, 102, 52],
      [372, 102, 12],
    ],
    "metal-s",
    {
      style: "fill:none",
      stroke: "var(--metal-s)",
      "stroke-width": "2.2",
    },
  );
  // return-air duct: elbow cutaway on top + vertical drop
  box(g, P, -64, 96, -18, 14, 120, 104, "slab");
  quad(
    g,
    P,
    [
      [-50, 150, 52],
      [56, 150, 52],
      [56, 184, 52],
      [-50, 184, 52],
    ],
    "int-back",
  );
  quad(
    g,
    P,
    [
      [-50, 150, 12],
      [56, 150, 12],
      [56, 150, 52],
      [-50, 150, 52],
    ],
    "int-floor",
  );
  quad(
    g,
    P,
    [
      [-50, 150, 52],
      [56, 150, 52],
      [56, 184, 52],
      [-50, 184, 52],
    ],
    "duct-air",
    { stroke: "none" },
  );
  lanesA.slice(0, 2).forEach((L, i) => {
    stream(g, smooth(L.slice(0, 3)), "w", false, i);
  });
  quad(
    g,
    P,
    [
      [-50, 184, 12],
      [56, 184, 12],
      [56, 184, 52],
      [-50, 184, 52],
    ],
    "metal-t",
  );
  line(
    g,
    P,
    [
      [-50, 184, 12],
      [56, 184, 12],
    ],
    { stroke: "var(--il-rim)", "stroke-width": "1" },
  );
  quad(
    g,
    P,
    [
      [-50, 180, 12],
      [56, 180, 12],
      [56, 184, 12],
      [-50, 184, 12],
    ],
    "metal-f",
  );
  quad(
    g,
    P,
    [
      [-50, 150, 12],
      [56, 150, 12],
      [56, 154, 12],
      [-50, 154, 12],
    ],
    "metal-f",
  );
  quad(
    g,
    P,
    [
      [56, 150, 12],
      [56, 150, 52],
      [56, 184, 52],
      [56, 184, 12],
    ],
    "metal-s",
  );
  quad(
    g,
    P,
    [
      [-50, 146, 8],
      [-46, 146, 8],
      [-46, 188, 8],
      [-50, 188, 8],
    ],
    "steel-f",
  );
  box(g, P, 22, 112, 12, 34, 38, 40, "metal", { noTop: true });
  // sensor on the return duct
  const sx = 30;
  const sy = 128;
  line(
    g,
    P,
    [
      [sx + 8, sy + 6, 12],
      [sx + 8, sy + 6, 26],
    ],
    {
      stroke: "var(--steel-f)",
      "stroke-width": "2",
      "stroke-linecap": "round",
    },
  );
  box(g, P, sx, sy, 4, 16, 14, 8, "sensor");
  const [gx, gy] = P(sx + 8, sy + 7, 4);
  el("circle", { cx: f1(gx), cy: f1(gy), r: 11, class: "glow-ring" }, g);
  el("circle", { cx: f1(gx), cy: f1(gy), r: 2.6, fill: "var(--glow)" }, g);
  // callout
  const co = el("g", { class: "il-callout" }, g);
  const lx = 112;
  const ly = 34;
  el(
    "path",
    {
      d: `M${f1(gx + 6)} ${f1(gy - 6)} L${f1(gx + 22)} ${ly + 5} L${lx - 4} ${ly + 5}`,
      fill: "none",
      stroke: "var(--glow)",
      "stroke-width": "1.3",
    },
    co,
  );
  el(
    "rect",
    {
      x: lx - 2,
      y: ly - 11,
      width: 112,
      height: 33,
      rx: 6,
      style: "fill:var(--pill-bg)",
      stroke: "var(--line)",
      "stroke-width": ".8",
    },
    co,
  );
  text(co, lx + 4, ly + 1, "RA-T", {
    "font-size": "10",
    "font-weight": "700",
    "font-family": "JetBrains Mono, monospace",
    style: "fill:var(--signal)",
  });
  text(co, lx + 32, ly + 1, "還気温度センサー", {
    "font-size": "9.5",
    "font-weight": "700",
    "font-family": "IBM Plex Sans JP, sans-serif",
    style: "fill:var(--ink)",
  });
  text(co, lx + 4, ly + 15, "部屋から戻る空気を測る", {
    "font-size": "8.6",
    "font-family": "IBM Plex Sans JP, sans-serif",
    style: "fill:var(--ink-2)",
  });
  // section labels (wide screens only: too small on a phone)
  const lab = (x: number, y: number, z: number, s: string) => {
    const [a, b] = P(x, y, z);
    text(g, a, b, s, {
      class: "il-lab",
      "font-size": "9",
      "font-weight": "500",
      "text-anchor": "middle",
      "font-family": "IBM Plex Sans JP, sans-serif",
      style: "fill:var(--il-lab)",
    });
  };
  lab(26, -26, 0, "外気ダンパー");
  lab(94, -26, 0, "フィルター");
  lab(150, -26, 0, "冷却コイル");
  lab(246, -26, 0, "遠心送風機・モーター");
  lab(370, 50, 12, "給気 →");
  lab(-20, 196, 30, "還気 ←");
  // cable from the sensor down to the controller
  const cab = [
    P(sx + 16, sy + 8, 8),
    P(64, sy + 8, 8),
    P(64, 114, 2),
    P(296, 114, 0),
    P(298, 108, -2),
    P(298, 2, -2),
  ];
  const last = cab[cab.length - 1] as Point;
  el(
    "path",
    {
      d: `M${cab.map((q) => `${f1(q[0])} ${f1(q[1])}`).join(" L")} C ${f1(last[0])} ${f1(last[1] + 24)}, 404 ${f1(last[1] + 6)}, 404 252`,
      fill: "none",
      stroke: "var(--cable)",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    g,
  );
  return serialiseChildren(svg);
}
