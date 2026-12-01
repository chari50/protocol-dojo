import { closestScale, engineeringValue, matchesMeter, matchingScales, SCALE_STEPS } from "../../../engine";

/**
 * Unit 4-2 「計器と比べて直し方を確かめる」: the gateway read a number from each point; a handheld meter
 * read the same spot. The learner tries ×1・×0.1・×0.01 until the value agrees with the
 * meter, so a forgotten scale (236℃) and a scale applied twice to a float32 that is
 * already in ℃ (an unneeded scale, 1.55℃) both show. Only inputs are written here; whether a scale agrees
 * comes from src/engine/engvalue.ts, and each point is checked to agree at exactly one scale.
 */

export type ReadKind = "int" | "float";

export const KIND_LABEL: Record<ReadKind, string> = {
  int: "整数・1レジスタ",
  float: "float32・2レジスタ",
};

export interface ScaleCardInput {
  key: string;
  name: string;
  /** The number the gateway read, at scale 1. */
  read: number;
  kind: ReadKind;
  meterName: string;
  meter: number;
  /** How far the meter may be off. */
  tolerance: number;
  unitLabel: string;
}

export interface ScaleCard extends ScaleCardInput {
  /** The one scale of SCALE_STEPS that agrees with the meter. */
  right: number;
  value: number;
}

export interface ScaleVariantInput {
  id: string;
  holdout?: boolean;
  device: string;
  cards: readonly ScaleCardInput[];
  /** The card the 予想 asks about (always tried at ×0.1). */
  ask: string;
}

export interface ScaleVariant extends Omit<ScaleVariantInput, "cards"> {
  cards: readonly ScaleCard[];
}

const C = (
  key: string,
  name: string,
  read: number,
  kind: ReadKind,
  meterName: string,
  meter: number,
  tolerance: number,
  unitLabel: string,
): ScaleCardInput => ({ key, name, read, kind, meterName, meter, tolerance, unitLabel });

const AHU4: readonly ScaleCardInput[] = [
  C("ra", "還気温度", 236, "int", "携帯温度計", 23.4, 0.5, "℃"),
  C("sa", "給気温度", 15.5, "float", "携帯温度計", 15.7, 0.5, "℃"),
  C("rh", "還気湿度", 4870, "int", "携帯湿度計", 48, 3, "%RH"),
  C("oa", "外気温度", 82, "int", "携帯温度計", 8, 0.5, "℃"),
];

export const SCALE_VARIANT_INPUTS: readonly ScaleVariantInput[] = [
  { id: "4-2-a", device: "空調機 AHU-4", cards: AHU4, ask: "ra" },
  {
    id: "4-2-b",
    device: "冷凍機 R-3",
    cards: [
      C("chwi", "冷水入口温度", 125, "int", "携帯温度計", 12.4, 0.5, "℃"),
      C("chwo", "冷水出口温度", 7.2, "float", "携帯温度計", 7.3, 0.5, "℃"),
      C("flow", "冷水の流量", 1530, "int", "携帯の流量計", 15.2, 0.5, "m³/h"),
      C("cdwi", "冷却水入口温度", 301, "int", "携帯温度計", 30, 0.5, "℃"),
    ],
    ask: "chwo",
  },
  { id: "4-2-h", holdout: true, device: "空調機 AHU-4", cards: AHU4, ask: "rh" },
];

export const SCALE_VARIANTS: readonly ScaleVariant[] = SCALE_VARIANT_INPUTS.map((v) => ({
  ...v,
  cards: v.cards.map((c) => {
    const ok = matchingScales(c.read, c.meter, c.tolerance);
    const right = closestScale(c.read, c.meter);
    if (ok.length !== 1 || ok[0] !== right) throw new Error(`4-2: ${c.name} must agree at exactly one scale`);
    return { ...c, right, value: engineeringValue(c.read, right) };
  }),
}));

export const cardOf = (v: ScaleVariant, key: string): ScaleCard => {
  const c = v.cards.find((x) => x.key === key);
  if (!c) throw new Error(`4-2: no card ${key}`);
  return c;
};

/** The scale the 予想 tries. */
export const ASK_SCALE = 0.1;

export function scaleVars(v: ScaleVariant): Record<string, string> {
  const c = cardOf(v, v.ask);
  const at = engineeringValue(c.read, ASK_SCALE);
  const ok = matchesMeter(at, c.meter, c.tolerance);
  return {
    point: c.name,
    read: String(c.read),
    meter_name: c.meterName,
    meter: String(c.meter),
    unit: c.unitLabel,
    right: ok ? "合う" : "合わない",
    wrong: ok ? "合わない" : "合う",
    answer: ok
      ? `合います。${c.read} × 0.1 ＝ ${at}${c.unitLabel} で、${c.meterName}の ${c.meter}${c.unitLabel} と近い値です。`
      : `合いません。${c.read} × 0.1 ＝ ${at}${c.unitLabel} で、${c.meterName}の ${c.meter}${c.unitLabel} と離れています。この点に合う倍率は ×${c.right} です。`,
    count: String(v.cards.length),
  };
}

/** The scale buttons. */
export const STEPS: readonly number[] = SCALE_STEPS;

export interface ScaleProgress {
  done: string[];
  current: ScaleCard | null;
  last: { card: ScaleCard; scale: number; right: boolean } | null;
  finished: boolean;
}

/** Cards in order, one at a time; only a scale tried on the card being asked counts. */
export function scaleProgress(v: ScaleVariant, actions: readonly Record<string, unknown>[]): ScaleProgress {
  const done: string[] = [];
  let last: ScaleProgress["last"] = null;
  const at = () => v.cards.find((c) => !done.includes(c.key)) ?? null;
  for (const a of actions) {
    const cur = at();
    if (!cur || a.action !== "scale" || a.card !== cur.key || typeof a.scale !== "number") continue;
    if (!STEPS.includes(a.scale)) continue;
    const right = a.scale === cur.right;
    if (right) done.push(cur.key);
    last = { card: cur, scale: a.scale, right };
  }
  const current = at();
  return { done, current, last, finished: current === null };
}

/** The line after a scale is tried. */
export function scaleFeedback(last: NonNullable<ScaleProgress["last"]>): string {
  const c = last.card;
  const got = engineeringValue(c.read, last.scale);
  const head = `${c.read} × ${last.scale} ＝ ${got}${c.unitLabel}。`;
  if (last.right) {
    if (c.kind === "float")
      return `${head}そうです。float32 は、はじめから小数の${c.unitLabel}で読めます。ここへ ×0.1 を掛けると ${engineeringValue(c.read, 0.1)}${c.unitLabel} になり、要らない倍率を掛けたことになります。`;
    return `${head}そうです。${c.meterName}の ${c.meter}${c.unitLabel} と合います。この点の倍率は ×${last.scale} です。`;
  }
  if (last.scale === 1 && c.kind === "int")
    return `${head}${c.meterName}の ${c.meter}${c.unitLabel} と離れています。倍率を掛け忘れると、こうなります。`;
  return `${head}${c.meterName}の ${c.meter}${c.unitLabel} と離れています。ほかの倍率をためしましょう。`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const SCALE_WORDS: readonly [string, string][] = [
  [
    "携帯の計器",
    "現場で同じ場所を測る、持ち運びの温度計などです。少しの差は、計器の精度や測る位置の違いで出ます。この画面では、温度 ±0.5℃・湿度 ±3%RH・流量 ±0.5 m³/h までの差を合うとみなします。",
  ],
  ["整数・1レジスタ", "1-4 で見た、小数点のない数です。読んだ数に倍率を掛けて、人が読む値にします。"],
  [
    "float32・2レジスタ",
    "1-4 で見た、レジスタを2つ使う小数です。読んだときから小数の値です。多くは℃などの単位のままですが、型だけで決めず、レジスタ表の倍率の欄も見ます。",
  ],
];

/** Shown when every card is done. */
export function scaleDone(v: ScaleVariant): string {
  const int = v.cards.find((c) => c.kind === "int");
  const fl = v.cards.find((c) => c.kind === "float");
  const forgot = int ? `${int.read}${int.unitLabel}` : "";
  const twice = fl ? `${engineeringValue(fl.read, 0.1)}${fl.unitLabel}` : "";
  return `携帯の計器と比べると、倍率を掛け忘れた値（${forgot}）も、要らない倍率を掛けた値（${twice}）も見つけられます。この道場が手本にしている製品 facility-point-gateway では、倍率を points.csv の scale 列に書き、ゲートウェイが1回だけ掛けてから送ります。`;
}

/** The 確認 is about R-3 (4-2-b): its figures are the stage there, whatever the version. */
export const CHECK_VARIANT = SCALE_VARIANTS[1] as ScaleVariant;
export const CHECK_KEYS = ["chwi", "chwo"] as const;

/** 確認's register list rows: name, kind, the list's scale (― for a float32). */
export const checkRows = (): { card: ScaleCard; listScale: string }[] =>
  CHECK_KEYS.map((k) => {
    const card = cardOf(CHECK_VARIANT, k);
    return { card, listScale: card.kind === "float" ? "―" : `×${card.right}` };
  });

/** The 触る screen as text for `npm run sheet`. */
export function scaleSheetTouch(v: ScaleVariant): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SCALE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${v.device} の点が1つずつ出ます。ゲートウェイが読んだ数（生の値。倍率を掛ける前）と、同じ場所を測った携帯の計器の値、合うとみなす差が並びます。倍率のボタン（${STEPS.map((s) => `×${s}`).join("・")}）を押すと、掛けた値が出ます。計器と合う倍率を見つけると、次の点に進みます。`,
    "",
    ...v.cards.map(
      (c, i) =>
        `${i + 1}. ${c.name}（${KIND_LABEL[c.kind]}）。ゲートウェイが読んだ数（生の値）: ${c.read}。${c.meterName}: ${c.meter}${c.unitLabel}（合うとみなす差 ±${c.tolerance}${c.unitLabel}）`,
    ),
    "",
    "押したあとに出る文（正しい倍率を押したときの文。上から順に解き、先に読まないでください）:",
    "",
    ...v.cards.map((c, i) => `${i + 1}. 「${scaleFeedback({ card: c, scale: c.right, right: true })}」`),
    "",
    `倍率を掛け忘れたとき（×1）の文の例: 「${(() => {
      const c = v.cards.find((x) => x.kind === "int");
      return c ? scaleFeedback({ card: c, scale: 1, right: false }) : "";
    })()}」`,
    "",
    `全部終えると: 「${scaleDone(v)}」`,
  ].join("\n");
}

/** The 予想 / 確認 stage figures as text (L-053). */
export function scaleSheetStage(v: ScaleVariant, step: "predict" | "check"): string {
  if (step === "predict") {
    const c = cardOf(v, v.ask);
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- ${v.device} の${c.name}（${KIND_LABEL[c.kind]}）`,
      `- ゲートウェイが読んだ数（生の値）: ${c.read}`,
      `- ${c.meterName}: ${c.meter}${c.unitLabel}`,
      `- 合うとみなす差: ±${c.tolerance}${c.unitLabel}`,
    ].join("\n");
  }
  return [
    `画面の図（確認の上に出ます）: ${CHECK_VARIANT.device} のレジスタ表と、読んだ数・携帯温度計`,
    "",
    ...checkRows().map(
      ({ card, listScale }) =>
        `- ${card.name}: ${KIND_LABEL[card.kind]}・倍率 ${listScale}。読んだ数 ${card.read}、${card.meterName} ${card.meter}${card.unitLabel}`,
    ),
  ].join("\n");
}
