/**
 * A tiny oblique-projection illustrator shared by the equipment drawings (AHU cutaway,
 * control cabinet). It builds an SVG node tree and serialises it to markup once, so the
 * drawings stay plain data and colours come only from tokens (var(--...)).
 */
export interface SvgNode {
  tag: string;
  attrs: Record<string, string | number>;
  children: SvgNode[];
  text?: string;
}

export type Point = [number, number];
export type Projector = (x: number, y: number, z: number) => Point;

export function root(): SvgNode {
  return { tag: "g", attrs: {}, children: [] };
}

export function el(tag: string, attrs: Record<string, string | number>, parent?: SvgNode): SvgNode {
  const n: SvgNode = { tag, attrs, children: [] };
  if (parent) parent.children.push(n);
  return n;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function serialise(n: SvgNode): string {
  const a = Object.entries(n.attrs)
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join("");
  const inner = (n.text !== undefined ? esc(n.text) : "") + n.children.map(serialise).join("");
  return `<${n.tag}${a}>${inner}</${n.tag}>`;
}

/** Children of a root node as markup (for an <svg> element's inner HTML). */
export function serialiseChildren(n: SvgNode): string {
  return n.children.map(serialise).join("");
}

export function makeP(ox: number, oy: number, kx = 0.52, kz = 0.34): Projector {
  return (x, y, z) => [ox + x + z * kx, oy - y - z * kz];
}

export const f1 = (n: number) => +n.toFixed(1);
export const pts = (arr: Point[]) => arr.map((p) => `${f1(p[0])},${f1(p[1])}`).join(" ");

type V3 = [number, number, number];

export function quad(
  g: SvgNode,
  P: Projector,
  corners: V3[],
  fill: string,
  extra: Record<string, string | number> = {},
): SvgNode {
  return el(
    "polygon",
    {
      points: pts(corners.map((c) => P(...c))),
      style: `fill:var(--${fill})`,
      stroke: "var(--il-edge)",
      "stroke-width": ".5",
      "stroke-linejoin": "round",
      ...extra,
    },
    g,
  );
}

export function line(g: SvgNode, P: Projector, list: V3[], attrs: Record<string, string | number>): SvgNode {
  return el("polyline", { points: pts(list.map((c) => P(...c))), fill: "none", ...attrs }, g);
}

export interface BoxOpts {
  t?: string;
  f?: string;
  s?: string;
  noTop?: boolean;
  noFront?: boolean;
  noSide?: boolean;
}

export function box(
  g: SvgNode,
  P: Projector,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  m: string,
  opts: BoxOpts = {},
): void {
  const t = opts.t || `${m}-t`;
  const f = opts.f || `${m}-f`;
  const s = opts.s || `${m}-s`;
  if (!opts.noTop) {
    quad(
      g,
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
      g,
      P,
      [
        [x, y + h, z],
        [x + w, y + h, z],
        [x + w, y + h, z + d],
      ],
      { stroke: "var(--il-rim)", "stroke-width": ".8" },
    );
  }
  if (!opts.noFront)
    quad(
      g,
      P,
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + h, z],
        [x, y + h, z],
      ],
      f,
    );
  if (!opts.noSide)
    quad(
      g,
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

/** A smooth path (Catmull-Rom as cubic Béziers) through the points. */
export function smooth(p: Point[]): string {
  const first = p[0] ?? [0, 0];
  let d = `M${f1(first[0])} ${f1(first[1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p1 = p[i] as Point;
    const p0 = p[i - 1] ?? p1;
    const p2 = p[i + 1] as Point;
    const p3 = p[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6] as Point;
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6] as Point;
    d += ` C${f1(c1[0])} ${f1(c1[1])} ${f1(c2[0])} ${f1(c2[1])} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}

export function arrowDefs(defs: SvgNode, id: string, color: string): void {
  const m = el(
    "marker",
    {
      id,
      viewBox: "0 0 10 10",
      refX: "6",
      refY: "5",
      markerWidth: "7",
      markerHeight: "7",
      markerUnits: "userSpaceOnUse",
      orient: "auto-start-reverse",
    },
    defs,
  );
  el("path", { d: "M1 1.2 L8.6 5 L1 8.8 Z", style: `fill:var(--${color})`, "stroke-linejoin": "round" }, m);
}

/** A soft drop shadow gradient (black at the given opacity, fading out). */
export function shadowDefs(defs: SvgNode, id: string, opacity: number): void {
  const sh = el("radialGradient", { id }, defs);
  el("stop", { offset: "0", style: `stop-color:var(--il-shadow);stop-opacity:${opacity}` }, sh);
  el("stop", { offset: "1", style: "stop-color:var(--il-shadow);stop-opacity:0" }, sh);
}

export interface PillOpts {
  fs?: number;
  k?: number;
  extra?: number;
  anchor?: "start" | "middle" | "end";
  cls?: string;
  bg?: string;
  stroke?: string;
  bold?: boolean;
  color?: string;
}

export function pill(g: SvgNode, x: number, y: number, text: string, opt: PillOpts = {}): SvgNode {
  const fs = opt.fs || 12.5;
  const padX = 6;
  const w = text.length * fs * (opt.k || 0.98) + padX * 2 + (opt.extra || 0);
  const h = fs + 8;
  const ax = opt.anchor === "end" ? x - w : opt.anchor === "middle" ? x - w / 2 : x;
  const gg = el("g", { class: opt.cls || "" }, g);
  el(
    "rect",
    {
      x: f1(ax),
      y: f1(y - h / 2),
      width: f1(w),
      height: h,
      rx: h / 2,
      style: `fill:${opt.bg || "var(--pill-bg)"};stroke:${opt.stroke || "var(--line)"}`,
      "stroke-width": "1",
    },
    gg,
  );
  const t = el(
    "text",
    {
      x: f1(ax + w / 2),
      y: f1(y + fs * 0.36),
      "text-anchor": "middle",
      "font-size": fs,
      "font-weight": opt.bold ? "700" : "500",
      "font-family": "IBM Plex Sans JP, sans-serif",
      style: `fill:${opt.color || "var(--ink-2)"}`,
    },
    gg,
  );
  t.text = text;
  return gg;
}

export function text(
  g: SvgNode,
  x: number,
  y: number,
  s: string,
  attrs: Record<string, string | number>,
): SvgNode {
  const t = el("text", { x: f1(x), y: f1(y), ...attrs }, g);
  t.text = s;
  return t;
}
