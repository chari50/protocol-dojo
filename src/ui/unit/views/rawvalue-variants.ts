import { engineeringValue, isoWithOffset, sameAsRaw, valueCandidates } from "../../../engine";

/**
 * Unit 4-1 「生の値と工学値」: a device's register list gives each point a scale (倍率) and
 * an offset (足す数). One point at a time, the learner picks the number that goes into
 * `value`; the learner's payload (1-8) then shows `raw` next to `value`. Only inputs are
 * written here: every value and every choice comes from src/engine/engvalue.ts, with the
 * conversion of facility-point-gateway (value = raw × scale + offset).
 */

export interface RawPointInput {
  key: string;
  name: string;
  pointId: string;
  raw: number;
  scale: number;
  offset: number;
  /** The unit as sent ("degC") and as read ("℃"). */
  unit: string;
  unitLabel: string;
}

export interface RawPoint extends RawPointInput {
  value: number;
  choices: number[];
}

export interface RawVariantInput {
  id: string;
  holdout?: boolean;
  device: string;
  /** In the order 触る asks them; the one with an offset is never last (L-043). */
  points: readonly RawPointInput[];
  /** The point the 予想 asks about. */
  ask: string;
  /** When the gateway read the values (UTC ms), and the site's UTC offset. */
  readAt: number;
  offsetMin: number;
}

export interface RawVariant extends Omit<RawVariantInput, "points"> {
  points: readonly RawPoint[];
  gatewayTs: string;
}

const P = (
  key: string,
  name: string,
  pointId: string,
  raw: number,
  scale: number,
  offset: number,
  unit: string,
  unitLabel: string,
): RawPointInput => ({ key, name, pointId, raw, scale, offset, unit, unitLabel });

export const RAW_VARIANT_INPUTS: readonly RawVariantInput[] = [
  {
    id: "4-1-a",
    device: "空調機 AHU-3",
    points: [
      P("ra", "還気温度", "AHU-3.RA-T", 235, 0.1, 0, "degC", "℃"),
      P("oa", "外気温度", "AHU-3.OA-T", 582, 0.1, -50, "degC", "℃"),
      P("hrs", "ファンの運転時間", "AHU-3.FAN-HRS", 1250, 1, 0, "h", "時間"),
    ],
    ask: "ra",
    readAt: Date.UTC(2026, 11, 1, 1, 20, 0),
    offsetMin: 540,
  },
  {
    id: "4-1-b",
    device: "冷却塔 CT-1",
    points: [
      P("cw", "冷却水出口温度", "CT-1.CW-OUT-T", 312, 0.1, 0, "degC", "℃"),
      P("wb", "外気の湿球温度", "CT-1.OA-WB-T", 718, 0.1, -50, "degC", "℃"),
      P("hrs", "ファンの運転時間", "CT-1.FAN-HRS", 3402, 1, 0, "h", "時間"),
    ],
    ask: "hrs",
    readAt: Date.UTC(2026, 11, 1, 5, 40, 0),
    offsetMin: 540,
  },
  {
    id: "4-1-h",
    holdout: true,
    device: "ボイラ B-1",
    points: [
      P("hw", "給湯温度", "B-1.HW-T", 6020, 0.01, 0, "degC", "℃"),
      P("oa", "外気温度", "B-1.OA-T", 455, 0.1, -50, "degC", "℃"),
      P("cnt", "燃焼回数", "B-1.BURN-CNT", 812, 1, 0, "count", "回"),
    ],
    ask: "hw",
    readAt: Date.UTC(2026, 11, 2, 22, 10, 0),
    offsetMin: 540,
  },
];

export const RAW_VARIANTS: readonly RawVariant[] = RAW_VARIANT_INPUTS.map((v) => ({
  ...v,
  points: v.points.map((p) => ({
    ...p,
    value: engineeringValue(p.raw, p.scale, p.offset),
    choices: valueCandidates(p.raw, p.scale, p.offset),
  })),
  gatewayTs: isoWithOffset(v.readAt, v.offsetMin),
}));

export const pointOf = (v: RawVariant, key: string): RawPoint => {
  const p = v.points.find((x) => x.key === key);
  if (!p) throw new Error(`4-1: no point ${key}`);
  return p;
};

/** 「倍率 ×0.1・足す数 −50」: a point's row of the register list, as the learner reads it. */
export const ruleText = (p: Pick<RawPointInput, "scale" | "offset">): string =>
  `倍率 ×${p.scale}${p.offset === 0 ? "" : `・足す数 ${minus(p.offset)}`}`;

/** −50 with the minus sign the screen uses. */
export const minus = (n: number): string => (n < 0 ? `−${Math.abs(n)}` : String(n));

export function rawVars(v: RawVariant): Record<string, string> {
  const p = pointOf(v, v.ask);
  const same = sameAsRaw(p.raw, p.scale, p.offset);
  return {
    device: v.device,
    point: p.name,
    scale: String(p.scale),
    raw: String(p.raw),
    value: String(p.value),
    unit: p.unitLabel,
    right: same ? "同じ数" : "違う数",
    wrong: same ? "違う数" : "同じ数",
    answer: same
      ? `同じ数です。倍率 ×1 なので、機器が返す ${p.raw} がそのまま ${p.value}${p.unitLabel} です。倍率が ×1 でない点では、2つの数が違います。`
      : `違う数です。機器が返すのは ${p.raw} で、×${p.scale} を掛けた ${p.value}${p.unitLabel} を value に入れます。`,
    count: String(v.points.length),
  };
}

/** The learner's payload of 1-8 with `raw` added, for a point (`value` from the engine). */
export function rawJson(v: RawVariant, p: RawPoint): string {
  return JSON.stringify(
    { point_id: p.pointId, raw: p.raw, value: p.value, unit: p.unit, gateway_ts: v.gatewayTs },
    null,
    2,
  );
}

/** Points in order, one at a time; only a pick for the point being asked counts. */
export interface RawProgress {
  done: string[];
  current: RawPoint | null;
  last: { point: RawPoint; pick: number; right: boolean } | null;
  finished: boolean;
}

export function rawProgress(v: RawVariant, actions: readonly Record<string, unknown>[]): RawProgress {
  const done: string[] = [];
  let last: RawProgress["last"] = null;
  const at = () => v.points.find((p) => !done.includes(p.key)) ?? null;
  for (const a of actions) {
    const cur = at();
    if (!cur || a.action !== "value" || a.point !== cur.key || typeof a.pick !== "number") continue;
    if (!cur.choices.includes(a.pick)) continue;
    const right = a.pick === cur.value;
    if (right) done.push(cur.key);
    last = { point: cur, pick: a.pick, right };
  }
  const current = at();
  return { done, current, last, finished: current === null };
}

/** The line under the picks: why a pick is off, or what the point teaches once right. */
export function rawFeedback(last: NonNullable<RawProgress["last"]>): string {
  const p = last.point;
  if (last.right) {
    if (sameAsRaw(p.raw, p.scale, p.offset))
      return `そうです。倍率 ×1 なので、value は生の値と同じ ${p.value} です。同じ数でも、raw と value は別の欄です。`;
    if (p.offset !== 0)
      return `そうです。${p.raw} × ${p.scale} ＋（${minus(p.offset)}）＝ ${p.value}。${p.name}の工学値は ${p.value}${p.unitLabel} です。マイナスの温度も 0 以上の数で運べるよう、この機器は ${Math.abs(p.offset)} ずらしています。足す数の有無は機器ごとに違います。`;
    return `そうです。${p.raw} × ${p.scale} ＝ ${p.value}。人が読むのは ${p.value}${p.unitLabel} で、機器の中の数は ${p.raw} のままです。`;
  }
  if (last.pick === p.raw) return `${p.raw} は、機器が返した数のままです。${ruleText(p)} で直しましょう。`;
  if (p.offset !== 0 && last.pick === engineeringValue(p.raw, p.scale))
    return `倍率は掛けました。足す数 ${minus(p.offset)} がまだです。`;
  return `${last.pick} では、${ruleText(p)} と合いません。もう一度計算しましょう。`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const RAW_WORDS: readonly [string, string][] = [
  [
    "生の値（raw）",
    "機器が返す数そのものです。1つのレジスタなら小数点のない整数で、型によってはマイナスも入ります（どちらかはレジスタ表の型で決まります）。",
  ],
  ["倍率・足す数", "レジスタ表に書かれた直し方です。生の値 × 倍率 ＋ 足す数 で、人が読む値にします。"],
  [
    "scale・offset",
    "この道場が手本にしている製品 facility-point-gateway（GitHub で公開されている、読み取り専用のゲートウェイ）の points.csv の列の名前です。scale が倍率、offset が足す数です。",
  ],
];

/** Shown when every point is done: the product, next to the payload of 1-8. */
export const RAW_DONE =
  "points.csv に scale・offset を書くと、ゲートウェイは value = raw × scale + offset で直してから送ります。この製品の送る形（json_v1）には raw の欄がなく、value には直したあとの工学値だけが入ります。";

/** Under the JSON: a reminder of 1-8 for newcomers. */
export const RAW_RECALL =
  "1-8 で組んだ送るデータ（point_id・value・unit・gateway_ts）に、見比べるため raw を並べた形です。手本の製品は raw を送りません（最後に説明します）。";

/** The register list as text (the 予想・触る・確認 figures and the sheet). */
export const listRows = (v: Pick<RawVariant, "points">): string[] =>
  v.points.map((p) => `${p.name}: ${ruleText(p)}（単位 ${p.unitLabel}）`);

/** The 確認 is about AHU-3 (4-1-a): its list is the stage there, whatever the version. */
export const CHECK_VARIANT = RAW_VARIANTS[0] as RawVariant;

/**
 * The 触る screen as text for `npm run sheet`: ことば, each point as shown (the row of the
 * register list, the raw value, the three choices), then what is shown after a right pick.
 */
export function rawSheetTouch(v: RawVariant): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...RAW_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ゲートウェイが${v.device} のレジスタを読みました（Modbus）。点が1つずつ出ます。レジスタ表の行と、機器が返した生の値を見て、value に入れる数を3つから選びます。違うときは理由の一言が返り、同じ点で選び直します。`,
    "",
    ...v.points.map(
      (p, i) =>
        `${i + 1}. ${p.name}（${ruleText(p)}、単位 ${p.unitLabel}）。機器が返した生の値: ${p.raw}。選択肢: ${p.choices.join("・")}`,
    ),
    "",
    "選んだあとに出る文（正しく選ぶと出ます。上から順に解き、先に読まないでください）:",
    "",
    ...v.points.flatMap((p, i) => [
      `${i + 1}. 「${rawFeedback({ point: p, pick: p.value, right: true })}」 このときの送るデータ:`,
      "",
      "```json",
      rawJson(v, p),
      "```",
      "",
    ]),
    `JSON の下の一言: 「${RAW_RECALL}」`,
    "",
    `全部終えると: 「${RAW_DONE}」`,
  ].join("\n");
}

/** The 予想 / 確認 stage figures as text (L-053). */
export function rawSheetStage(v: RawVariant, step: "predict" | "check"): string {
  if (step === "predict") {
    const p = pointOf(v, v.ask);
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- ${v.device} のレジスタ表: ${p.name}は ${ruleText(p)}`,
    ].join("\n");
  }
  const c = CHECK_VARIANT;
  return [
    `画面の図（確認の上に出ます）: ${c.device} のレジスタ表と、いま読んだ生の値`,
    "",
    ...c.points.map((p) => `- ${p.name}: ${ruleText(p)}、生の値 ${p.raw}`),
  ].join("\n");
}
