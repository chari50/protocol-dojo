/**
 * Unit 1-1 「23.5℃がクラウドに届くまで」: the path picture used by every unit
 * (curriculum B-1): 4 points ①センサー ②制御盤 ③ゲートウェイ（中に outbox） ④クラウド,
 * and 3 segments named A–C so they never mix with the point numbers.
 * 「送信」 is not a place: it is what happens on segment C.
 *
 * Only inputs live here. Nothing is computed: the value is what the sensor measured.
 */

export interface PathVariant {
  id: string;
  holdout?: boolean;
  /** The measured value as the controller shows it. */
  value: string;
}

export const PATH_VARIANTS: readonly PathVariant[] = [
  { id: "1-1-a", value: "23.5" },
  { id: "1-1-b", value: "22.8" },
  { id: "1-1-h", value: "24.1", holdout: true },
];

export const PATH_POINTS = [
  { no: "①", name: "センサー", role: "温度を測る部品です。空調機の還気のダクトに付いています。" },
  {
    no: "②",
    name: "制御盤",
    role: "センサーの値を受け取り、その値などを使って空調機を動かす機器の入った盤です。",
  },
  {
    no: "③",
    name: "ゲートウェイ",
    role: "制御盤から値を読み、クラウドが受け取れる形に直して送る機器です。",
  },
  {
    no: "④",
    name: "クラウド",
    role: "インターネットの向こうにあるコンピューターです。届いた値をためて、グラフや分析に使います。",
  },
] as const;

export type PathTarget = "A" | "B" | "C" | "outbox";

/** What the learner taps, in the suggested order. */
export const PATH_TARGETS: readonly PathTarget[] = ["A", "B", "C", "outbox"];

export const PATH_TARGET_TEXT: Record<PathTarget, { title: string; from: string; role: string }> = {
  A: {
    title: "区間A",
    from: "①センサー → ②制御盤",
    role: "センサーは電線で制御盤につながっています。制御盤は、届いた電気の信号を温度の値に直して持っています。",
  },
  B: {
    title: "区間B",
    from: "②制御盤 → ③ゲートウェイ",
    role: "ゲートウェイが、建物の中のネットワークで制御盤に値を聞きに行きます。制御盤が決まった話し方（1-2 で扱います）で答えます。読むのは、設備の管理者の許可を取ってからです。",
  },
  C: {
    title: "区間C",
    from: "③ゲートウェイ → ④クラウド",
    role: "ゲートウェイが、インターネット越しにクラウドへ値を送ります（これが「送信」です）。相手が本物のクラウドかを確かめ、途中で中身を見られたり書き換えられたりしないよう、暗号にして送ります（HTTPS）。",
  },
  outbox: {
    title: "outbox",
    from: "③ゲートウェイの中",
    role: "送り出し待ちの値をためておく箱です。インターネットが切れている間も値をため、つながったら順に送ります。ためておける量と期間には上限があり、その範囲なら値は失われません。ゲートウェイ自体が止まっている間は、値を読めません。",
  },
};

/** The `look` taps since the unit was started (newest last), read defensively. */
export function looks(actions: readonly Record<string, unknown>[]): PathTarget[] {
  const out: PathTarget[] = [];
  for (const a of actions) {
    if (a.action !== "look" || typeof a.target !== "string") continue;
    if ((PATH_TARGETS as readonly string[]).includes(a.target)) out.push(a.target as PathTarget);
  }
  return out;
}

export interface PathProgress {
  seen: PathTarget[];
  /** The last thing tapped (its text is shown), or null. */
  current: PathTarget | null;
  /** The first target not seen yet, in the suggested order. */
  next: PathTarget | null;
  done: boolean;
}

export function pathProgress(actions: readonly Record<string, unknown>[]): PathProgress {
  const all = looks(actions);
  const seen = PATH_TARGETS.filter((t) => all.includes(t));
  const next = PATH_TARGETS.find((t) => !seen.includes(t)) ?? null;
  return { seen, current: all.at(-1) ?? null, next, done: next === null };
}

export const pathVars = (v: PathVariant) => ({ value: v.value });
