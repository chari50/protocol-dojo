import { type CutScene, noticesCut, type ReadWay, secondsToNextAsk } from "../../../engine";

/**
 * Unit 2-4 「3つの読み方を並べる」: no new concept. The learner puts cards about polling
 * (2-1), COV (2-2) and Trap (2-3) into a table: who starts, what is missed, how it is made
 * up for. The 予想 asks whether the gateway finds out about a cut line while it lasts; the
 * answer comes from src/engine/compare.ts (only its own request finds the cut).
 *
 * Devices keep their earlier assignments (L-035): AHU-1's 還気温度 is read every 60 s in 2-1
 * and subscribed with COV in 2-2; UPS-1 sends its state as Traps in 2-3. A Trap or a COV
 * notification is a 知らせ, never a 返事 (L-044).
 */

export const WAY_LABEL: Record<ReadWay, string> = { poll: "ポーリング", cov: "COV", trap: "Trap" };
export const WAYS: readonly ReadWay[] = ["poll", "cov", "trap"];

export type RowKey = "who" | "miss" | "fix";
export const ROW_LABEL: Record<RowKey, string> = {
  who: "だれが始めるか",
  miss: "何を取りこぼすか",
  fix: "どう補うか",
};
export const ROWS: readonly RowKey[] = ["who", "miss", "fix"];

export interface CompareVariant {
  id: string;
  holdout?: boolean;
  way: ReadWay;
  /** 「COV で受ける点」: the question's subject. */
  subject: string;
  device: string;
  point: string;
  /** The premises drawn in the 予想 figure (no answer in them). */
  premises: readonly string[];
  scene: CutScene;
}

/** Ten minutes of cut line in every version. */
export const CUT_S = 600;

export const COMPARE_VARIANTS: readonly CompareVariant[] = [
  {
    id: "2-4-a",
    way: "cov",
    subject: "COV で受ける点",
    device: "空調機 AHU-1",
    point: "還気温度",
    premises: [
      "ゲートウェイは 0秒に COV で購読し、3000秒（50分）ごとに購読し直す",
      "値が変わると、機器が通知を送る",
      "購読した 600秒後から、通信が10分切れる",
    ],
    scene: { way: "cov", renew: 3000, cutAt: 600, cutS: CUT_S },
  },
  {
    id: "2-4-b",
    way: "poll",
    subject: "60秒ごとに読む点",
    device: "空調機 AHU-1",
    point: "還気温度",
    premises: ["ゲートウェイは 0秒から 60秒ごとに読みに行く", "読み始めて 630秒後から、通信が10分切れる"],
    scene: { way: "poll", interval: 60, first: 0, cutAt: 630, cutS: CUT_S },
  },
  {
    id: "2-4-h",
    holdout: true,
    way: "trap",
    subject: "Trap で受ける点",
    device: "UPS-1",
    point: "状態",
    premises: [
      "UPS-1 は、状態が変わると Trap を送る",
      "ゲートウェイは UDP の 162 番で待ち、読みには行かない",
      "600秒後から、通信が10分切れる",
    ],
    scene: { way: "trap", cutAt: 600, cutS: CUT_S },
  },
];

const minutes = (s: number) => `${s / 60}分`;

/** The 予想's answer, from the engine. */
export function compareAnswer(v: CompareVariant): string {
  const next = secondsToNextAsk(v.scene);
  if (noticesCut(v.scene)) return `気づけます。切れてから${next}秒後の読み取りに、返事が来ません。`;
  if (v.way === "cov")
    return `気づけません。通知が来ないのは、値が変わらないときと同じに見えます。ゲートウェイが次に機器へ話しかける（購読し直す）のは、切れてから${minutes(next ?? 0)}後です。`;
  return "気づけません。Trap は機器が送る知らせで、ゲートウェイは受け口で待っています。来ないことは、切れたことと見分けられません。";
}

export function compareVars(v: CompareVariant): Record<string, string> {
  const yes = noticesCut(v.scene);
  return {
    subject: v.subject,
    cut: String(v.scene.cutS / 60),
    right: yes ? "気づける" : "気づけない",
    wrong: yes ? "気づけない" : "気づける",
    answer: compareAnswer(v),
  };
}

export interface CompareCard {
  key: string;
  row: RowKey;
  /** The card as shown before the pick (no read-way name in it). */
  text: string;
  way: ReadWay;
  /** Said once placed right. */
  note: string;
}

/**
 * Twelve cards for nine cells: every row has a second card for one column, and the last
 * card of each row goes to a column already filled, so no card is found by elimination
 * (L-043・L-056). Cards do not carry the column names (L-098).
 */
export const COMPARE_CARDS: readonly CompareCard[] = [
  {
    key: "who-poll",
    row: "who",
    text: "ゲートウェイが、決まった間隔で問い合わせる",
    way: "poll",
    note: "ポーリングは、ゲートウェイが始めます（2-1）。",
  },
  {
    key: "who-trap",
    row: "who",
    text: "機器が自分から送り、ゲートウェイは受け口を開けて待つ",
    way: "trap",
    note: "Trap は機器が始める知らせです。ゲートウェイは UDP の 162 番で待ち、受け取っても返事をしません（2-3）。",
  },
  {
    key: "who-cov",
    row: "who",
    text: "ゲートウェイが期限付きで申し込み、そのあとは機器が送る",
    way: "cov",
    note: "COV は、ゲートウェイが購読を申し込み、そのあとは値が幅以上変わったときに機器が知らせます（2-2）。",
  },
  {
    key: "who-poll2",
    row: "who",
    text: "ゲートウェイの問い合わせに、機器が返事で値を返す",
    way: "poll",
    note: "問い合わせに返事が来る形も、ポーリングです。返事が来なければ、ゲートウェイはそこで通信の切れ目に気づけます。",
  },
  {
    key: "miss-poll",
    row: "miss",
    text: "問い合わせと問い合わせの間に始まって終わった、短い山",
    way: "poll",
    note: "読んだ瞬間の値しか残らないので、間隔より短い変化は残らないことがあります（2-1）。",
  },
  {
    key: "miss-trap",
    row: "miss",
    text: "UDP の 162 番に届くはずだった知らせが、途中で消えた分",
    way: "trap",
    note: "Trap は送りっぱなしで、途中で消えても送り直されません（2-3）。",
  },
  {
    key: "miss-cov",
    row: "miss",
    text: "機器に設定された幅より小さい変化",
    way: "cov",
    note: "幅（COV_Increment）より小さい変化は、決まりどおり知らされません（2-2）。",
  },
  {
    key: "miss-cov2",
    row: "miss",
    text: "申し込みの期限が切れたあとの変化",
    way: "cov",
    note: "購読の期限が切れると、通知は黙って止まります（2-2）。",
  },
  {
    key: "fix-poll",
    row: "fix",
    text: "見たい変化の長さと、機器と回線が受けられる回数から間隔を決める",
    way: "poll",
    note: "間隔を短くするほど問い合わせが増えるので、両方から決めます（2-1）。",
  },
  {
    key: "fix-trap",
    row: "fix",
    text: "ときどき UPS の状態を読みに行き、届かなかった知らせに気づく",
    way: "trap",
    note: "Trap に加えてときどき状態を読めば、消えた知らせにも気づけます（2-3）。",
  },
  {
    key: "fix-cov",
    row: "fix",
    text: "期限の前に申し込み直し、ときどき値も読みに行く",
    way: "cov",
    note: "期限の前に購読し直し、ときどき読みに行けば、通知が来ないのが「変わっていない」のか「切れている」のかを見分けられます。",
  },
  {
    key: "fix-trap2",
    row: "fix",
    text: "受け取った側が返事をする知らせ（Inform）に、機器が対応しているかを確かめる",
    way: "trap",
    note: "Inform なら、受け取った側が返事（Response）を返すので、届いたかを送る側が確かめられます（RFC 3416 §4.2.7）。対応しているかは機器しだいです。",
  },
];

const ROW_RETRY: Record<RowKey, string> = {
  who: "だれが最初に相手へ送るかを考えて、もう一度選びましょう。",
  miss: "その読み方で、どんなときに値や知らせが来ないかを考えて、もう一度選びましょう。",
  fix: "その読み方の取りこぼしを、どうやって見つけるかを考えて、もう一度選びましょう。",
};

export interface CompareProgress {
  placed: string[];
  current: CompareCard | null;
  last: { card: CompareCard; pick: ReadWay; right: boolean } | null;
  done: boolean;
}

const isWay = (x: unknown): x is ReadWay => x === "poll" || x === "cov" || x === "trap";

/** Cards in order, one at a time; only a pick for the card being asked counts. */
export function compareProgress(actions: readonly Record<string, unknown>[]): CompareProgress {
  const placed: string[] = [];
  let last: CompareProgress["last"] = null;
  const at = () => COMPARE_CARDS.find((c) => !placed.includes(c.key)) ?? null;
  for (const a of actions) {
    const cur = at();
    if (!cur || a.action !== "place" || a.card !== cur.key || !isWay(a.pick)) continue;
    const right = a.pick === cur.way;
    if (right) placed.push(cur.key);
    last = { card: cur, pick: a.pick, right };
  }
  const current = at();
  return { placed, current, last, done: current === null };
}

export function compareFeedback(last: NonNullable<CompareProgress["last"]>): string {
  if (!last.right) return ROW_RETRY[last.card.row];
  const w = WAY_LABEL[last.card.way];
  return `そうです。${w}${/[A-Za-z]$/.test(w) ? " " : ""}の欄です。${last.card.note}`;
}

/** The cards placed in one cell, in order. */
export const cellCards = (placed: readonly string[], row: RowKey, way: ReadWay): CompareCard[] =>
  COMPARE_CARDS.filter((c) => c.row === row && c.way === way && placed.includes(c.key));

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const COMPARE_WORDS: readonly [string, string][] = [
  ["ポーリング（2-1）", "ゲートウェイが、決まった間隔で読みに行く読み方です。"],
  ["COV（2-2）", "ゲートウェイが購読しておき、値が幅以上変わったときに機器から知らせてもらう読み方です。"],
  ["Trap（2-3）", "SNMP で、機器が自分から送る知らせです。受け取った側は返事をしません。"],
];

/** The words other trades use for the same two shapes (opened on demand). */
export const COMPARE_ALIASES: readonly [string, string][] = [
  ["中央監視で聞く言い方の例", "決まった間隔で集める「定周期収集」と、状態が変わったときの知らせ「状変」"],
  [
    "Web で聞く言い方の例",
    "決まった間隔で取りに行く「定期的な GET（プル）」と、相手から届く「Webhook（プッシュ）」",
  ],
];

/** Shown when every card is placed. */
export const COMPARE_DONE =
  "知らせてもらう読み方（COV・Trap）は通信を減らせますが、知らせが来ないことに気づく役は、こちらから読む読み方が持ちます。この道場が手本にしている製品 facility-point-gateway は、COV の購読を読み取り専用の外として使わず、SNMP も Get で読みます。決まった間隔で読み、変わったときだけ送る設定でも、900秒（既定）送らなければ今の値を送って、「変わっていない」と「止まっている」をクラウドで見分けられるようにしています。";

/** The 確認's two points (fixed text, same as the question). */
export const CHECK_ROWS: readonly [string, string][] = [
  ["空調機 AHU-1 の還気温度", "COV で購読（機器に設定された幅 0.5℃・購読には期限）"],
  ["UPS-1 の状態", "Trap で受ける（UDP の 162 番で待つ）"],
];

/** The 触る screen as text for `npm run sheet`. */
export function compareSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...COMPARE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: 表の列は ${WAYS.map((w) => WAY_LABEL[w]).join("・")}、行は ${ROWS.map((r) => ROW_LABEL[r]).join("・")} です。カードが1枚ずつ出ます（${COMPARE_CARDS.length}枚。1つの欄に2枚入ることもあります）。カードを読み、${WAYS.map((w) => WAY_LABEL[w]).join("・")} のボタンから、どの列に置くかを選びます。違うときは、行ごとの「〜を考えて、もう一度選びましょう。」が返り、同じカードで選び直します。`,
    "",
    ...COMPARE_CARDS.map((c, i) => `${i + 1}. （${ROW_LABEL[c.row]}）${c.text}`),
    "",
    `「言い換えを開く」を押すと出る文: ${COMPARE_ALIASES.map(([a, b]) => `${a}: ${b}`).join("。")}`,
    "",
    "選んだあとに出る文（正しく選ぶと出ます。上から順に解き、先に読まないでください）:",
    "",
    ...COMPARE_CARDS.map((c, i) => `${i + 1}. 「${compareFeedback({ card: c, pick: c.way, right: true })}」`),
    "",
    `全部終えると: 「${COMPARE_DONE}」`,
  ].join("\n");
}

/** The 予想 / 確認 stage figures as text (L-053). */
export function compareSheetStage(v: CompareVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      `画面の図（問いの上に出ます）: ${v.device} の${v.point}`,
      "",
      ...v.premises.map((p) => `- ${p}`),
    ].join("\n");
  return ["画面の図（確認の上に出ます）:", "", ...CHECK_ROWS.map(([a, b]) => `- ${a}: ${b}`)].join("\n");
}
