import { box, el, f1, line, makeP, pill, quad, root, serialiseChildren, shadowDefs, text } from "./ahu-iso";
import "./ahu.css";

/**
 * The control cabinet with its front cover removed: controller DDC-1 on the upper rail,
 * the gateway and its outbox on the lower rail, and the uplink to the cloud time-series
 * DB with a JSON packet travelling along it. Returns SVG inner markup.
 */
export function drawCabinet(lcdText: string, packet: string, still: boolean): string {
  const svg = root();
  const defs = el("defs", {}, svg);
  const cg = el("linearGradient", { id: "cloudG2", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
  el("stop", { offset: "0", style: "stop-color:var(--cloud-1)" }, cg);
  el("stop", { offset: "1", style: "stop-color:var(--cloud-2)" }, cg);
  shadowDefs(defs, "gwShadow", 0.22);
  const P = makeP(26, 190, 0.5, 0.3);
  const g = el("g", {}, svg);
  const W = 236;
  const H = 140;
  const Dp = 44;
  el("ellipse", { cx: 160, cy: 196, rx: 170, ry: 10, fill: "url(#gwShadow)" }, g);
  // wall-mounted cabinet
  quad(
    g,
    P,
    [
      [0, 0, Dp],
      [W, 0, Dp],
      [W, H, Dp],
      [0, H, Dp],
    ],
    "panel-t",
  );
  quad(
    g,
    P,
    [
      [0, 0, 0],
      [0, 0, Dp],
      [0, H, Dp],
      [0, H, 0],
    ],
    "int-side",
  );
  quad(
    g,
    P,
    [
      [0, 0, 0],
      [W, 0, 0],
      [W, 0, Dp],
      [0, 0, Dp],
    ],
    "panel-s",
  );
  for (const ry of [100, 52]) box(g, P, 8, ry, Dp - 4, W - 16, 4, 3, "steel");
  // slotted wiring duct
  box(g, P, 8, 8, Dp - 12, W - 16, 14, 12, "metal");
  for (let x = 14; x < W - 12; x += 8) {
    const [a1, b1] = P(x, 16, Dp - 12);
    el("rect", { x: f1(a1), y: f1(b1 - 4), width: 2.2, height: 6, style: "fill:var(--metal-s)" }, g);
  }
  // DDC-1 on the upper rail
  box(g, P, 18, 84, Dp - 18, 64, 40, 14, "panel", { t: "ctl-body-1", f: "ctl-body-2", s: "ctl-edge" });
  const [la, lb] = P(25, 116, Dp - 18);
  el("rect", { x: f1(la), y: f1(lb), width: 40, height: 13, rx: 2, style: "fill:var(--lcd-bg)" }, g);
  text(g, la + 4, lb + 10, lcdText, {
    "font-size": "9",
    "font-family": "DotGothic16, monospace",
    style: "fill:var(--lcd-ink)",
  });
  for (let k = 0; k < 2; k++) {
    const [a1, b1] = P(68 + k * 6, 120, Dp - 18);
    el(
      "circle",
      { cx: f1(a1), cy: f1(b1), r: 1.6, fill: "var(--led)", class: `led-blink${k ? " b2" : ""}` },
      g,
    );
  }
  // terminal blocks
  for (let k = 0; k < 7; k++) box(g, P, 104 + k * 9, 92, Dp - 14, 7, 22, 10, "metal");
  // gateway + outbox on the lower rail
  box(g, P, 26, 36, Dp - 22, 78, 44, 18, "gw");
  for (let k = 0; k < 4; k++) {
    const [a1, b1] = P(33 + k * 7, 72, Dp - 22);
    el(
      "circle",
      {
        cx: f1(a1),
        cy: f1(b1),
        r: 1.8,
        fill: "var(--led)",
        class: `led-blink${k % 2 ? " b2" : ""}`,
        style: `animation-delay:${k * 0.25}s`,
      },
      g,
    );
  }
  for (let k = 0; k < 3; k++) {
    const [a1, b1] = P(33 + k * 13, 48, Dp - 22);
    el(
      "rect",
      {
        x: f1(a1),
        y: f1(b1 - 8),
        width: 9,
        height: 7,
        rx: 1,
        style: "fill:var(--gw-s)",
        stroke: "var(--gw-t)",
        "stroke-width": ".6",
      },
      g,
    );
  }
  const [ga, gb] = P(78, 64, Dp - 22);
  text(g, ga, gb, "GW", {
    "font-size": "9",
    "font-weight": "700",
    "font-family": "JetBrains Mono, monospace",
    style: "fill:var(--metal-t)",
  });
  box(g, P, 110, 36, Dp - 22, 34, 44, 18, "gw");
  const [oa, ob] = P(116, 64, Dp - 22);
  el("rect", { x: f1(oa), y: f1(ob), width: 22, height: 4.5, rx: 2.2, fill: "var(--signal-fill)" }, g);
  for (let k = 0; k < 4; k++) {
    const [a1, b1] = P(116, 56 - k * 4.4, Dp - 22);
    el("rect", { x: f1(a1), y: f1(b1), width: 22, height: 2.6, rx: 1, style: "fill:var(--gw-s)" }, g);
  }
  // power supply
  box(g, P, 160, 36, Dp - 20, 30, 44, 16, "panel");
  // cable DDC -> GW (Modbus TCP)
  const c1 = P(40, 84, Dp - 16);
  const c2 = P(44, 80, Dp - 20);
  el(
    "path",
    {
      d: `M${f1(c1[0])} ${f1(c1[1])} C ${f1(c1[0] - 14)} ${f1(c1[1] + 10)}, ${f1(c2[0] - 16)} ${f1(c2[1] - 4)}, ${f1(c2[0])} ${f1(c2[1])}`,
      fill: "none",
      stroke: "var(--cable)",
      "stroke-width": "2.2",
      "stroke-linecap": "round",
    },
    g,
  );
  // cabinet top + right side + front frame
  quad(
    g,
    P,
    [
      [0, H, 0],
      [W, H, 0],
      [W, H, Dp],
      [0, H, Dp],
    ],
    "panel-t",
  );
  line(
    g,
    P,
    [
      [0, H, 0],
      [W, H, 0],
    ],
    { stroke: "var(--il-rim)", "stroke-width": "1" },
  );
  quad(
    g,
    P,
    [
      [W, 0, 0],
      [W, 0, Dp],
      [W, H, Dp],
      [W, H, 0],
    ],
    "panel-s",
  );
  for (const [x0, y0, w0, h0] of [
    [0, 0, 6, H],
    [W - 6, 0, 6, H],
    [0, 0, W, 6],
    [0, H - 6, W, 6],
  ] as const)
    quad(
      g,
      P,
      [
        [x0, y0, 0],
        [x0 + w0, y0, 0],
        [x0 + w0, y0 + h0, 0],
        [x0, y0 + h0, 0],
      ],
      "panel-f",
    );
  // uplink through a cable gland on the roof, out to the cloud
  const u0 = P(96, 80, Dp - 14);
  const u1 = P(200, H, Dp / 2);
  el(
    "path",
    {
      d: `M${f1(u0[0])} ${f1(u0[1])} C ${f1(u0[0] + 30)} ${f1(u0[1] - 30)}, ${f1(u1[0] - 20)} ${f1(u1[1] + 10)}, ${f1(u1[0])} ${f1(u1[1])}`,
      fill: "none",
      stroke: "var(--cable)",
      "stroke-width": "2",
      "stroke-linecap": "round",
    },
    g,
  );
  box(g, P, 194, H, Dp / 2 - 4, 10, 5, 8, "steel");
  const up = `M${f1(u1[0] + 2)} ${f1(u1[1] - 5)} C ${f1(u1[0] + 10)} ${f1(u1[1] - 60)}, 330 70, 352 62`;
  el(
    "path",
    {
      d: up,
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": "2.2",
      "stroke-dasharray": "3 6",
      "stroke-linecap": "round",
      class: "path-now",
    },
    svg,
  );
  const cl = el("g", { transform: "translate(312 16)" }, svg);
  el(
    "path",
    {
      d: "M22 66 C4 66 0 46 16 40 C14 20 40 12 50 26 C58 8 92 8 98 30 C118 26 128 46 116 58 C124 66 116 74 104 74 L28 74 C22 74 22 70 22 66 Z",
      fill: "url(#cloudG2)",
      stroke: "var(--cloud-edge)",
      "stroke-width": "1",
    },
    cl,
  );
  for (let k = 0; k < 3; k++)
    el(
      "rect",
      {
        x: 38,
        y: 36 + k * 8,
        width: 24,
        height: 7,
        rx: 3.5,
        style: `fill:var(--metal-${["t", "f", "s"][k]})`,
        stroke: "var(--il-edge)",
        "stroke-width": ".5",
      },
      cl,
    );
  el(
    "polyline",
    {
      points: "70,60 76,52 82,56 88,44 94,48 100,40",
      fill: "none",
      stroke: "var(--air-cool)",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    cl,
  );
  // the JSON packet leaving the gateway
  const pk = el("g", still ? { transform: "translate(292 84)" } : {}, svg);
  const pw = Math.max(100, packet.length * 6.6 + 12);
  el(
    "rect",
    {
      x: f1(-pw / 2),
      y: -12,
      width: f1(pw),
      height: 24,
      rx: 8,
      style: "fill:var(--surface)",
      stroke: "var(--signal-fill)",
      "stroke-width": "1.6",
    },
    pk,
  );
  text(pk, 0, 3.8, packet, {
    "text-anchor": "middle",
    "font-size": "10",
    "font-weight": "700",
    "font-family": "JetBrains Mono, monospace",
    style: "fill:var(--ink)",
  });
  if (!still)
    el(
      "animateMotion",
      {
        dur: "3.4s",
        repeatCount: "indefinite",
        path: up,
        keyPoints: "0;1",
        keyTimes: "0;1",
        calcMode: "spline",
        keySplines: ".45 0 .3 1",
      },
      pk,
    );
  // labels
  const [l1x] = P(50, 0, 0);
  const [l2x] = P(65, 0, 0);
  const [l3x] = P(127, 0, 0);
  pill(svg, l1x, 30, "制御盤 DDC-1", { anchor: "middle", fs: 12 });
  pill(svg, l2x, 201, "ゲートウェイ", {
    anchor: "middle",
    fs: 12,
    bold: true,
    color: "var(--accent)",
    stroke: "var(--accent)",
  });
  pill(svg, l3x + 10, 201, "outbox", { anchor: "middle", fs: 12, k: 0.6 });
  pill(svg, 372, 100, "時系列DB", { anchor: "middle", fs: 12 });
  return serialiseChildren(svg);
}

const reducedMotion = () => {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/** Cabinet scene for the last step: the value now leaves the gateway as JSON. */
export function ControllerCabinet({ value }: { value: string }) {
  const markup = drawCabinet(`${value}℃`, `{"value":${value}}`, reducedMotion());
  return (
    <svg
      class="cabinet"
      viewBox="0 0 440 210"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="制御盤からゲートウェイへ値が届き、JSON になってクラウドの時系列DBへ送られていく様子。"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
