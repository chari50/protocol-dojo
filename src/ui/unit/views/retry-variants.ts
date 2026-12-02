import {
  BUSY_FOR_S,
  backoffSendsToDelivery,
  backoffTimes,
  FIXED_EVERY_S,
  LONGEST_WAIT_S,
  RETENTION_DEFAULT_S,
  RETRY_AFTER_CAP_S,
  RETRY_HOWS,
  RETRY_SCENES,
  type RetryHow,
  type RetryRun,
  type RetryScene,
  RUN_WINDOW_S,
  rejectedPile,
  retryRun,
} from "../../../engine";

/**
 * Unit 6-3 「API が受け付けないときの送り直し」: one outbox item sent again in two scenes (an API
 * busy for 10 minutes with 429, and one that rejects the JSON with 400) three ways (every 10 s,
 * with the widening wait, set aside after one send). Every count and time comes from
 * src/engine/retry.ts, which mirrors facility-point-gateway's drain.py (retry_delay) and
 * sender.py (classify_response).
 *
 * Point: AHU-1.RA-T (還気温度) sent by GW-1, as in 6-2 and 7-2. The 確認 is about the same point
 * after a points.csv change, with 422 (not a code the 触る uses, L-117・L-172).
 */

/** "0秒" / "1分30秒" / "15分" / "1時間". */
export function secText(s: number): string {
  if (s === 0) return "0秒";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}時間` : ""}${m ? `${m}分` : ""}${sec ? `${sec}秒` : ""}`;
}

/** "0秒" / "30秒" / "60分30秒": minutes only, so a time past an hour is not read as the window (1時間30分). */
export function minSecText(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m === 0) return `${sec}秒`;
  return `${m}分${sec ? `${sec}秒` : ""}`;
}

/** "10:00" (minutes:seconds from the first send). */
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export const SCENE_LABEL: Readonly<Record<RetryScene, string>> = {
  busy: `429（混んでいる）`,
  reject: "400（JSON の形を受け付けない）",
};
export const SCENE_TEXT: Readonly<Record<RetryScene, string>> = {
  busy: `API が混んでいて、最初の${BUSY_FOR_S / 60}分は 429 を返し、そのあとは受け取ります。待つ長さを返事で指定することもありますが、この場面では付きません。`,
  reject:
    "API が、この1件の JSON の形を受け付けず、400 を返します。JSON の形や中身を受け付けない返事は、何度送っても変わりません。",
};
export const HOW_LABEL: Readonly<Record<RetryHow, string>> = {
  fixed: `${FIXED_EVERY_S}秒ごとに送る`,
  backoff: "間を倍に広げる",
  aside: "別の置き場へ",
};
export const HOW_TEXT: Readonly<Record<RetryHow, string>> = {
  fixed: `${FIXED_EVERY_S}秒ごとに送り直す`,
  backoff: `30秒・60秒・120秒…と、待つ間を倍に広げて送り直す（長くても${LONGEST_WAIT_S / 60}分）`,
  aside: "送り直さず、1回で別の置き場に移す",
};

export const RETENTION_H = RETENTION_DEFAULT_S / 3600;

/** One run of 触る: scene × how. */
export const RUNS: readonly { scene: RetryScene; how: RetryHow }[] = RETRY_SCENES.flatMap((scene) =>
  RETRY_HOWS.map((how) => ({ scene, how })),
);
export const runKey = (scene: RetryScene, how: RetryHow) => `${scene}-${how}`;

/** The short result on the button after the run. */
export function runShort(r: RetryRun): string {
  const where =
    r.end === "delivered"
      ? `${clock(r.deliveredAt ?? 0)} に届いた`
      : r.end === "outbox"
        ? "outbox に残る"
        : "別の置き場";
  return `${r.requests}回・${where}`;
}

/** The sentence shown after a run (all numbers from the engine). */
export function runNote(scene: RetryScene, how: RetryHow): string {
  const r = retryRun(scene, how);
  if (scene === "busy") {
    if (how === "fixed")
      return `30分のうち ${r.requests}回送りました。最初の${BUSY_FOR_S / 60}分の ${r.requests - 1}回は 429 で、${clock(r.deliveredAt ?? 0)} の回で届きました。混んでいる API に、${FIXED_EVERY_S}秒ごとに要求を重ねています。`;
    if (how === "backoff") {
      const fixed = retryRun("busy", "fixed");
      return `${r.requests}回送り、${clock(r.deliveredAt ?? 0)} の回で届きました。429 の間に送ったのは ${r.requests - 1}回です。届くのは${FIXED_EVERY_S}秒ごとより ${secText((r.deliveredAt ?? 0) - (fixed.deliveredAt ?? 0))} 遅れますが、送った回数は ${fixed.requests}回から ${r.requests}回に減りました。`;
    }
    return `1回送って 429 が返り、1件を別の置き場に移しました。API が${BUSY_FOR_S / 60}分で戻っても、この1件は、人が戻すまで届きません。`;
  }
  if (how === "aside")
    return "1回送って 400 が返り、1件を別の置き場に移しました。outbox から外れ、何が受け付けられなかったかを、人が JSON を見て確かめられます。";
  const pre =
    how === "fixed"
      ? `30分で ${r.requests}回送り、${r.requests}回とも 400 でした。outbox に入れたときの JSON のまま送るので、返事は変わりません。`
      : `${r.requests}回送り、${r.requests}回とも 400 でした。送った回数は減りましたが、返事は変わりません。`;
  return `${pre}この1件は outbox に残り、${RETENTION_H}時間たつと、送れないまま消えます（6-2）。`;
}

export interface RetryTouch {
  /** Runs done, as keys, in the order first done. */
  done: string[];
  last: { scene: RetryScene; how: RetryHow } | null;
  all: boolean;
}

const isScene = (x: unknown): x is RetryScene => (RETRY_SCENES as readonly unknown[]).includes(x);
const isHow = (x: unknown): x is RetryHow => (RETRY_HOWS as readonly unknown[]).includes(x);

/** The runs from `run` actions (read defensively). */
export function retryTouch(actions: readonly Record<string, unknown>[]): RetryTouch {
  const done: string[] = [];
  let last: RetryTouch["last"] = null;
  for (const a of actions) {
    if (a.action !== "run" || !isScene(a.scene) || !isHow(a.how)) continue;
    const k = runKey(a.scene, a.how);
    if (!done.includes(k)) done.push(k);
    last = { scene: a.scene, how: a.how };
  }
  return { done, last, all: done.length === RUNS.length };
}

/** 「ことば」 of 触る. */
export const RETRY_WORDS: readonly [string, string][] = [
  [
    "送り直し",
    "届かなかった1件を outbox に残し、もう一度送ることです。送るのは、outbox に入れたときの JSON のままです。",
  ],
  [
    "別の置き場",
    "outbox から外して、人が確かめるまで取っておく所です。この製品は quarantine と呼び、既定で30日残します。",
  ],
  [
    "取り出す数",
    "回線が戻ると、この製品は outbox から古い順に50件ずつ取り出し、1件ずつ送ります。429・503 や返事なしが来たら、取り出した残りは outbox に戻し、次の回に回します。400 などが返った件は別の置き場に移し、残りはそのまま送り続けます。",
  ],
];

export const RETRY_PREMISE_LEAD = "問いとは場面が違います。";
export const RETRY_PREMISE = `GW-1 が、AHU-1 の還気温度の1件を API へ送ります。返事と送り直し方を選ぶと、${RUN_WINDOW_S / 60}分を進めます（${clock(RUN_WINDOW_S)} ちょうどは入れません）。429 や返事なしのときの、1〜2秒あけた試し直し（この製品は3回まで）は、1回と数えます。400 では試し直しません。`;

export const RETRY_DONE = `${RUNS.length}つをためしました。同じ送り方でも、返事によって、送った回数と1件の行き先が変わりました。`;

/** Said after the term (AfterTerm): what the product does with each reply. */
export const RETRY_PRODUCT = `製品の例: facility-point-gateway は、429・408・425・5xx と返事がない回は、outbox に残して 30秒・60秒・120秒…（長くても${LONGEST_WAIT_S / 60}分）と間を広げて送り直します。この待ちに、ばらつき（ジッター）は付けません。1回の送りの中の試し直しでは、Retry-After があれば${RETRY_AFTER_CAP_S}秒まで待ちます。400・404・422 などは別の置き場（quarantine）に移し、gateway requeue-quarantine で戻すまで送りません。戻した件も入れたときの JSON のまま送るので、JSON の中身が原因なら、API の側で受け付けるようにしてから戻します。401・403 はトークンを確かめるようログに出し、5分ごとに送り直します。`;

// ---------------------------------------------------------------- 予想

export interface RetryVariant {
  id: string;
  holdout?: boolean;
  /** How long the API answers 503 (maintenance), s. */
  downS: number;
}

export const RETRY_VARIANTS: readonly RetryVariant[] = [
  { id: "6-3-a", downS: 5400 },
  { id: "6-3-b", downS: 3 * 3600 },
  { id: "6-3-h", holdout: true, downS: 2 * 3600 },
];

export function retryVars(v: RetryVariant): Record<string, string> {
  const times = backoffTimes(v.downS);
  const noCap = backoffTimes(v.downS, false).length;
  const toDelivery = backoffSendsToDelivery(v.downS);
  const last = times.at(-1) ?? 0;
  const next = last + LONGEST_WAIT_S;
  return {
    d: secText(v.downS),
    right: String(times.length),
    w1: String(noCap),
    w2: String(toDelivery),
    answer: `${times.length}回です。送る時刻は ${times.map(minSecText).join("・")} です。待つ間が${LONGEST_WAIT_S / 60}分に届いてからは、ずっと${LONGEST_WAIT_S / 60}分ごとです。次の ${minSecText(next)} の回で届きますが、${minSecText(v.downS)}を過ぎているので数えません（数えると ${toDelivery}回）。上限がなければ、待つ間は16分・32分…と伸び、${noCap}回になります。次の画面で、返事の種類ごとに送り直し方を比べましょう。`,
  };
}

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "GW-1 → 社内の API（AHU-1 の点を10分ごとに送る）",
  "先週: points.csv の unit の欄を書き換えた",
  "それから: AHU-1 の還気温度の件にだけ 422 が返る",
];

/** The pile of rejected items when they are sent again every minute (the 確認's 解説). */
export const CHECK_PILE = rejectedPile(600, 60);

// ---------------------------------------------------------------- sheet

export function retrySheetStage(v: RetryVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）:", "", ...predictLines(v).map((l) => `- ${l}`)].join("\n");
  return ["画面の図（確認の上に出ます）:", "", ...CHECK_LINES.map((l) => `- ${l}`)].join("\n");
}

export function predictLines(v: RetryVariant): string[] {
  return [
    "GW-1: outbox の1件を API へ送る",
    `API: 保守のため${secText(v.downS)}のあいだ 503 を返し続ける（Retry-After は付かない。そのあと受け取る）`,
    `送り直し: 失敗するたびに、待つ間を 30秒・60秒・120秒…と倍にする。待つ間は長くても${LONGEST_WAIT_S / 60}分`,
    "数え方: 503 が返り始めた時刻の最初の1回も数える。503 が終わったあとに届いた回は数えない。1回の送りの中の、1〜2秒あけた試し直しは1回と数える",
  ];
}

export function retrySheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...RETRY_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${RETRY_PREMISE_LEAD}${RETRY_PREMISE}`,
    "",
    "返事（ボタンの組の見出し）:",
    ...RETRY_SCENES.map((s) => `- ${SCENE_LABEL[s]}: ${SCENE_TEXT[s]}`),
    "",
    "送り直し方（どちらの組にも3つのボタン）:",
    ...RETRY_HOWS.map((h) => `- 「${HOW_LABEL[h]}」: ${HOW_TEXT[h]}`),
    "",
    `ためすこと: ${RUNS.length}つのボタンを1つずつ押す（押すと、そのボタンに「送った回数・1件の行き先」が出ます）。`,
    "",
    "押したあとに出る文（そのボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...RUNS.map(
      ({ scene, how }) =>
        `- ${SCENE_LABEL[scene]} ×「${HOW_LABEL[how]}」: ボタンに「${runShort(retryRun(scene, how))}」、下に「${runNote(scene, how)}」`,
    ),
    `- ${RUNS.length}つとも押すと: 「${RETRY_DONE}」`,
  ].join("\n");
}
