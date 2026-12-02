/**
 * 次のテーマの予想: one question per theme, asked on the ふりかえり日 before the theme
 * starts. The answer is shown on a later day (src/core/progress/reflection.ts).
 * The last choice is always 「わからない」. Statements that rest on a calculation are
 * checked against src/engine in reflection.test.tsx.
 */
export interface ForecastQuestion {
  id: string;
  theme: number;
  /** 40 characters or fewer. */
  question: string;
  choices: readonly string[];
  /** Index of the right choice. */
  answer: number;
  /** One sentence why, shown with the answer. */
  explain: string;
}

export const FORECASTS: readonly ForecastQuestion[] = [
  {
    id: "f2-polling",
    theme: 2,
    question: "60秒ごとに読むとき、20秒だけ続いた温度の山は記録に残るでしょうか？",
    choices: ["必ず残る", "残らないことがある", "わからない"],
    answer: 1,
    explain: "読むのは60秒に1回なので、山が読む時刻と時刻の間に収まると、記録には残りません。",
  },
  {
    id: "f3-discovery",
    theme: 3,
    question: "読みたい点の番地や識別子は、どうやって知るでしょう？",
    choices: ["点の名前から自動で決まる", "機器の資料や機器への問い合わせで確かめる", "わからない"],
    answer: 1,
    explain: "番地や識別子は機器ごとに違います。資料を読んだり、機器に一覧を問い合わせたりして確かめます。",
  },
  {
    id: "f4-scale",
    theme: 4,
    question: "レジスタから 235 が届きました。温度は何℃でしょう？",
    choices: ["235℃", "倍率が分からないと決められない", "わからない"],
    answer: 1,
    explain: "機器によっては10倍した整数で送ります。倍率と単位を資料で確かめるまで、温度は決められません。",
  },
  {
    id: "f5-quality",
    theme: 5,
    question: "センサーの線が外れても、最後の値が届き続けることはあるでしょうか？",
    choices: ["ない", "ある", "わからない"],
    answer: 1,
    explain:
      "最後に読めた値で答え続ける機器があります。値が新しく測られたかは、時刻や値の動きもあわせて確かめます。",
  },
  {
    id: "f6-outbox",
    theme: 6,
    question: "回線が切れていた間の値は、どう扱うのがよいでしょう？",
    choices: ["送れなかった値は捨てる", "ゲートウェイにためて、つながったら送る", "わからない"],
    answer: 1,
    explain: "送る前にゲートウェイの中にためておけば、回線が戻ったときに、抜けなく送り直せます。",
  },
  {
    id: "f7-series",
    theme: 7,
    question: "時系列DBで1点の値を時刻順に並べるには、何が要るでしょう？",
    choices: ["値だけ", "どの点かを示すIDと、時刻", "わからない"],
    answer: 1,
    explain: "どの点の値かと、いつの値かが分からないと、同じ点の値を時刻順に並べられません。",
  },
  {
    id: "f8-readonly",
    theme: 8,
    question: "読み取り用のゲートウェイに、機器へ書き込む機能は要るでしょうか？",
    choices: ["あると便利なので入れる", "入れない", "わからない"],
    answer: 1,
    explain: "読むだけなら書き込みは要りません。入れなければ、誤って設備を動かすこともありません。",
  },
];

export function forecastFor(theme: number): ForecastQuestion | undefined {
  return FORECASTS.find((f) => f.theme === theme);
}

export function forecastById(id: string): ForecastQuestion | undefined {
  return FORECASTS.find((f) => f.id === id);
}
