import {
  API_TIMEOUT_S,
  type Attempt,
  CUTS,
  type Cut,
  type DeliveryRun,
  deliveryRun,
  isoWithOffset,
  RECEIVERS,
  type Receiver,
} from "../../../engine";

/**
 * Unit 6-4 「返事が来ないまま送り直す」: one item is sent, the line breaks on the way there or on
 * the way back, and the gateway sends the same item again. The learner picks where the line
 * breaks and what the cloud does with each request, sends, and reads two logs side by side: the
 * gateway's (which cannot tell the two breaks apart) and the cloud's (rows kept). Every count and
 * status comes from src/engine/dedup.ts (deliveryRun), which mirrors facility-point-gateway's
 * sender (api.timeout_s 10 s, a timeout is a RETRY, 2xx and 409 are delivered) and InfluxDB's
 * duplicate points (the same series and time merge into one point).
 */

/** The 触る item: AHU-1's 給気温度 (AHU-1.SA-T, as 3-1・6-2・7-2), read at 13:20 by GW-1. */
export const SCENE_TAG = "AHU-1.SA-T";
export const SCENE_NAME = "給気温度";
export const SCENE_GATEWAY = "GW-1";
const READ_AT = Date.UTC(2026, 11, 1, 4, 20, 0);
const OFFSET = 540;
/** A shortened measurement_id: the real one is a UUIDv5; no answer depends on its digits. */
export const SCENE_ID = "4c1e07b2-…";

export const SENT_ITEM = {
  measurement_id: SCENE_ID,
  tag_name: SCENE_TAG,
  timestamp: isoWithOffset(READ_AT, OFFSET),
  value: 16.4,
} as const;

/** One item, one field a line (short enough to keep the controls on screen at 390px). */
export const itemJson = (): string =>
  `[{\n${Object.entries(SENT_ITEM)
    .map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(",\n")}\n}]`;
export const ITEM_CAPTION = "送る1件（3-1 の json_v1 の形。項目は一部）";

export const CUT_LABEL: Readonly<Record<Cut, string>> = {
  none: "切らない",
  request: "行き（要求）の途中",
  reply: "帰り（返事）の途中",
};
export const RECEIVER_LABEL: Readonly<Record<Receiver, string>> = {
  append: "足していく表",
  key: "番号を見る受け口",
  series: "点と時刻で上書きする DB",
};

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const DEDUP_WORDS: readonly [string, string][] = [
  [
    "measurement_id",
    "ゲートウェイが1件ごとに付ける番号です。ゲートウェイ・tag_name・読んだ時刻（秒まで）から作るので、同じ1件を送り直しても同じ番号になります。",
  ],
  [
    "返事を待つ長さ",
    `この製品は、API の返事を ${API_TIMEOUT_S}秒（api.timeout_s の既定）待ちます。来なければ、届かなかったときと同じ扱いで、その1件を outbox に残して送り直します。`,
  ],
  [RECEIVER_LABEL.append, "受けた1件を、そのまま1行ずつ足していく表です。measurement_id は見ません。"],
  [
    RECEIVER_LABEL.key,
    "前に受けた measurement_id なら足さずに 409 を返し、初めての番号なら表に足して 200 を返す受け口です。この受け口では、409 は「前に受けた」という返事です（前の結果を 200 で返す受け口もあります）。",
  ],
  [
    RECEIVER_LABEL.series,
    "同じ系列（ここでは tag_name）・同じ時刻の値が来たら、新しい値で上書きして1つにする DB です。InfluxDB は measurement・タグの組・時刻で見分けます。",
  ],
];

// ---------------------------------------------------------------- 触る

/** The things to try in 触る (any order): [where it breaks, who receives]. */
export const TASKS = ["reply-append", "request-append", "reply-key", "reply-series"] as const;
export type Task = (typeof TASKS)[number];
export const TASK_GOAL: Readonly<Record<Task, { cut: Cut; receiver: Receiver }>> = {
  "reply-append": { cut: "reply", receiver: "append" },
  "request-append": { cut: "request", receiver: "append" },
  "reply-key": { cut: "reply", receiver: "key" },
  "reply-series": { cut: "reply", receiver: "series" },
};

export interface DedupSim {
  cut: Cut;
  receiver: Receiver;
  /** The last send, with the settings it was made with; null before the first. */
  last: { cut: Cut; receiver: Receiver; run: DeliveryRun } | null;
  done: Task[];
}

/** The first settings, chosen so that no task is done before the learner acts. */
export const START: { cut: Cut; receiver: Receiver } = { cut: "none", receiver: "append" };

/** The scene from `cut`, `receiver` and `send` actions (read defensively). */
export function dedupSim(actions: readonly Record<string, unknown>[]): DedupSim {
  let { cut, receiver } = START;
  let last: DedupSim["last"] = null;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "cut" && CUTS.includes(a.cut as Cut)) cut = a.cut as Cut;
    else if (a.action === "receiver" && RECEIVERS.includes(a.receiver as Receiver))
      receiver = a.receiver as Receiver;
    else if (a.action === "send") {
      last = { cut, receiver, run: deliveryRun(cut, receiver) };
      for (const k of TASKS) {
        const g = TASK_GOAL[k];
        if (!done.includes(k) && g.cut === cut && g.receiver === receiver) done.push(k);
      }
    }
  }
  return { cut, receiver, last, done };
}

/** The gateway's log line of one attempt. */
export function gatewayLine(a: Attempt, i: number): string {
  const n = `${i + 1}回目`;
  if (a.seen === null) return `${n}: 返事なし（${API_TIMEOUT_S}秒待って打ち切り）→ outbox に残して送り直す`;
  // What the product does with a 409 is 6-1's and the 確認's question, so 触る only logs it (L-117).
  if (a.seen === 409) return `${n}: ${a.seen}（送り直しはここまで）`;
  return `${n}: ${a.seen} → 届いたとして outbox から消す`;
}

/** What happened in the cloud on one attempt. */
export function cloudLine(a: Attempt, i: number, receiver: Receiver): string {
  const n = `${i + 1}回目`;
  if (!a.reached) return `${n}: 要求が着かなかった（何も足していない）`;
  const reply = a.seen === null ? "。返事は途中で消えた" : "";
  if (a.added) return `${n}: 受けて1行足し、${a.status} を返した${reply}`;
  if (receiver === "key") return `${n}: 前と同じ番号なので足さず、${a.status} を返した${reply}`;
  return `${n}: 同じ tag_name・同じ時刻なので、新しい値で上書きした（${a.status} を返した）${reply}`;
}

const runOf = (k: Task) => deliveryRun(TASK_GOAL[k].cut, TASK_GOAL[k].receiver);
const rowsOf = (k: Task) => runOf(k).rows;

/** Title and the text shown once each task is done. */
export function taskText(k: Task): { title: string; done: string } {
  const g = TASK_GOAL[k];
  const title = `「${CUT_LABEL[g.cut]}」で切り、「${RECEIVER_LABEL[g.receiver]}」に送る`;
  const r = runOf(k);
  if (k === "reply-append")
    return {
      title,
      done: `残ったのは ${r.rows}行でした。API は1回目を受けて足してから返しましたが、その返事が途中で消えました。ゲートウェイは同じ1件を送り直し、表はそれも足しました。`,
    };
  if (k === "request-append")
    return {
      title,
      done: `残ったのは ${r.rows}行でした。1回目は API に着く前に切れました。ゲートウェイの記録はどちらも『${API_TIMEOUT_S}秒待って返事なし』で、この記録からは見分けられません（すぐ『つながらない』と返るエラーなら、着いていないと分かります）。`,
    };
  if (k === "reply-key")
    return {
      title,
      done: `残ったのは ${r.rows}行です。2回目の measurement_id が1回目と同じなので、受け口は足さずに ${r.attempts[1]?.status} を返しました。ゲートウェイの送り直しも、ここで終わりました。`,
    };
  return {
    title,
    done: `残った値は${r.rows === 1 ? "1つ" : `${r.rows}つ`}です。送り直した1件は tag_name も時刻も同じなので、新しい値で上書きされました。値も同じなので、見た目は1回送ったときと変わりません。`,
  };
}

export const DEDUP_DONE = `4つをためしました。返事が来ないとき、ゲートウェイには、要求が着いたのか分かりません。送り直すと、足していく表には ${rowsOf("reply-append")}行が残り、同じ1件を見分ける受け手なら ${rowsOf("reply-key")}行のままでした。`;

// ---------------------------------------------------------------- 予想

export interface DedupVariant {
  id: string;
  holdout?: boolean;
  /** Where the first attempts break. */
  cut: Cut;
  /** Attempts lost in a row before one gets through. */
  lost: number;
  /** The scene in words (the head of the question). */
  scene: string;
}

export const DEDUP_VARIANTS: readonly DedupVariant[] = [
  { id: "6-4-a", cut: "reply", lost: 1, scene: "1回目の返事だけが、保存後に消えた" },
  { id: "6-4-b", cut: "request", lost: 1, scene: "1回目の要求が、API の手前で切れた" },
  { id: "6-4-h", holdout: true, cut: "reply", lost: 2, scene: "保存後の返事が2回続けて消えた" },
];

export const variantRows = (v: DedupVariant): number => deliveryRun(v.cut, "append", v.lost).rows;

/** Two wrong counts for the options, distinct from the right one and each other. */
function wrongCounts(right: number, lost: number): [number, number] {
  const pool = [1, lost + 1, 0, 2, 3].filter((n) => n !== right);
  const [a = 0, b = 0] = [...new Set(pool)];
  return [a, b];
}

export function dedupVars(v: DedupVariant): Record<string, string> {
  const run = deliveryRun(v.cut, "append", v.lost);
  const right = run.rows;
  const [w1, w2] = wrongCounts(right, v.lost);
  const sends = run.attempts.length;
  const why =
    v.cut === "reply"
      ? `API は${v.lost === 1 ? "1回目" : `初めの${v.lost}回`}を受けて表に足してから返しましたが、その返事が途中で消えました。ゲートウェイには返事が来ないので、着いていないときと見分けられず、同じ1件を送り直します。表は受けた順に足すので、同じ値が ${right}行になります。`
      : `1回目の要求は API に着く前に切れたので、表には何も足されていません。送り直した${sends}回目だけが足されます。ゲートウェイから見ると、返事が来ないのは、返事が途中で消えたときと同じです。`;
  return {
    scene: v.scene,
    right: String(right),
    w1: String(w1),
    w2: String(w2),
    answer: `${right}行です。${why}次の画面で、切れる所と受け手を変えてみましょう。`,
  };
}

// ---------------------------------------------------------------- 確認

/**
 * The 確認's scene: AHU-1's 還気温度 read at 13:10, sent to a receiver that knows measurement_id.
 * The first reply was lost (a timeout), the second attempt got 409, and the table keeps one row.
 */
export const CHECK_TAG = "AHU-1.RA-T";
const CHECK_RUN = deliveryRun("reply", "key", 1);
/** Rows the check's table keeps, and the gateway's attempts and last status: from the engine. */
export const CHECK_ROW_COUNT = CHECK_RUN.rows;
export const CHECK_ATTEMPTS = CHECK_RUN.attempts.length;
export const CHECK_LAST_STATUS = CHECK_RUN.attempts.at(-1)?.seen ?? null;
export const CHECK_ROWS: readonly { timestamp: string; value: number; id: string }[] = Array.from(
  { length: CHECK_ROW_COUNT },
  () => ({ timestamp: "13:10:00", value: 24.3, id: "9a7c51d0-…" }),
);
/** The gateway's log of the 確認's item, on one line so the stage stays above the drawer (L-109). */
export const CHECK_LOG = `ゲートウェイの記録: 1回目 タイムアウト → 2回目 ${CHECK_LAST_STATUS}`;

// ---------------------------------------------------------------- sheet

export function dedupSheetStage(_v: DedupVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      "- 道のりの絵: 区間C（ゲートウェイ→クラウド）で1件を送る",
      `- ゲートウェイ（${SCENE_GATEWAY}）: AHU-1 の${SCENE_NAME}の1件を API へ送る。返事を${API_TIMEOUT_S}秒待ち、来なければ同じ1件を送り直す（返事が来るまで）`,
      "- クラウドの受け口: 受けた1件を、表に1行ずつ足していく（measurement_id は見ない）",
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    `- クラウドの表（${CHECK_TAG} の 13:10 の行）: ${CHECK_ROWS.map((r) => `${r.timestamp}・${r.value}・measurement_id ${r.id}`).join(" ／ ")}`,
    `- 表の下の1行: ${CHECK_LOG}`,
  ].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function dedupSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...DEDUP_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の上: ${ITEM_CAPTION}`,
    "",
    "```json",
    itemJson(),
    "```",
    "",
    `その下に、切れる所（${CUTS.map((c) => CUT_LABEL[c]).join("／")}）と受け手（${RECEIVERS.map((r) => RECEIVER_LABEL[r]).join("／")}）を選ぶボタンと、「送る」のボタンがあります。最初は「${CUT_LABEL[START.cut]}」「${RECEIVER_LABEL[START.receiver]}」。送ると、ゲートウェイの記録（1回ごとの返事）と、クラウドの中（1回ごとに何をしたか）と、クラウドに残った行の数が並んで出ます。最初の状態は、どのためすことにも当たりません。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => {
      const g = TASK_GOAL[k];
      const r = runOf(k);
      return [
        `- ${i + 1} のあと:`,
        `  - ゲートウェイの記録: ${r.attempts.map(gatewayLine).join(" ／ ")}`,
        `  - クラウドの中: ${r.attempts.map((a, j) => cloudLine(a, j, g.receiver)).join(" ／ ")}`,
        `  - 「${taskText(k).done}」`,
      ].join("\n");
    }),
    `- 4つを終えると: 「${DEDUP_DONE}」`,
  ].join("\n");
}
