import { isoWithOffset, outboxBacklog, RETENTION_DEFAULT_S, readsDuring } from "../../../engine";

/**
 * Unit 6-2 「回線が切れている間の値」: cut the line to the cloud, let time pass, restore it,
 * and watch the outbox count rise and fall; then leave the line down longer than the
 * retention and see the oldest items go. Every count comes from src/engine/send.ts
 * (outboxBacklog), which mirrors facility-point-gateway: one outbox row per read value
 * (runner.py), oldest first when sending again (store.py ORDER BY id), pending rows older
 * than retention_hours (default 72) deleted by the sweep.
 */

/** The 触る scene: AHU-1's two points of 1-8, read every 10 minutes. */
export const SCENE_POINTS: readonly { id: string; name: string }[] = [
  { id: "AHU-1.RA-T", name: "還気温度" },
  { id: "AHU-1.SA-T", name: "給気温度" },
];
export const SCENE_INTERVAL_S = 600;
export const SCENE_RETENTION_S = RETENTION_DEFAULT_S;
/** The two steps of the clock, hours. */
export const SHORT_H = 1;
export const LONG_H = 96;
/** When the line is cut in the scene (10:00 JST). */
const CUT_AT = Date.UTC(2026, 11, 1, 1, 0, 0);
const OFFSET = 540;

const hours = (s: number) => s / 3600;
export const RETENTION_H = hours(SCENE_RETENTION_S);

export interface OutboxSim {
  up: boolean;
  /** Seconds the line has been down (0 while up). */
  outageS: number;
  /** Items in the outbox now. */
  kept: number;
  /** Items deleted unsent in this outage (older than the retention). */
  dropped: number;
  /** Items the cloud received after the line came back. */
  delivered: number;
  /** Tasks done, in order. */
  reached: number;
  /** What the counts were when each reached task was done, in task order. */
  records: TaskRecord[];
  done: boolean;
}

/** The counts at the moment a task was done; its text is written from these. */
export interface TaskRecord {
  /** Seconds the line had been down. */
  outageS: number;
  /** Items read while down. */
  read: number;
  /** Items in the outbox. */
  kept: number;
  /** Items deleted unsent. */
  dropped: number;
  /** Items sent when the line came back (restore only). */
  sent: number;
}

/** The things to try in 触る, in order. */
export const TASKS = ["short", "restore", "long"] as const;
export type Task = (typeof TASKS)[number];

const backlog = (outageS: number) =>
  outboxBacklog(SCENE_POINTS.length, SCENE_INTERVAL_S, outageS, SCENE_RETENTION_S);

/** The scene from the `line` and `advance` actions (read defensively). */
export function outboxSim(actions: readonly Record<string, unknown>[]): OutboxSim {
  let up = true;
  let outageS = 0;
  let delivered = 0;
  let reached = 0;
  const records: TaskRecord[] = [];
  const record = (outage: number, sent: number) => {
    const b = backlog(outage);
    records.push({ outageS: outage, read: b.read, kept: b.kept, dropped: b.dropped, sent });
    reached += 1;
  };
  for (const a of actions) {
    if (a.action === "line" && typeof a.up === "boolean") {
      if (a.up === up) continue;
      if (a.up) {
        const kept = backlog(outageS).kept;
        delivered += kept;
        if (TASKS[reached] === "restore" && kept > 0) record(outageS, kept);
        outageS = 0;
      }
      up = a.up;
    } else if (a.action === "advance" && (a.hours === SHORT_H || a.hours === LONG_H)) {
      if (up) continue;
      outageS += a.hours * 3600;
      const b = backlog(outageS);
      if (TASKS[reached] === "short" && b.kept > 0 && b.dropped === 0) record(outageS, 0);
      else if (TASKS[reached] === "long" && b.dropped > 0) record(outageS, 0);
    }
  }
  const b = backlog(outageS);
  return {
    up,
    outageS,
    kept: b.kept,
    dropped: b.dropped,
    delivered,
    reached,
    records,
    done: reached >= TASKS.length,
  };
}

/** "HH:MM" (JST) of the k-th read after the cut (k from 1), with the day when it is not the first. */
export function readClock(k: number): string {
  const iso = isoWithOffset(CUT_AT + k * SCENE_INTERVAL_S * 1000, OFFSET);
  const day = iso.slice(8, 10);
  return `${Number(iso.slice(5, 7))}/${Number(day)} ${iso.slice(11, 16)}`;
}

/** The oldest and newest item in the outbox, or null when it is empty. */
export function edgeRows(sim: OutboxSim): { oldest: string; newest: string } | null {
  if (sim.kept === 0) return null;
  const reads = readsDuring(sim.outageS, SCENE_INTERVAL_S);
  const keptReads = sim.kept / SCENE_POINTS.length;
  const first = reads - keptReads + 1;
  const [p0, p1] = SCENE_POINTS;
  return {
    oldest: `${p0?.id}（${readClock(first)} に読んだ値）`,
    newest: `${p1?.id}（${readClock(reads)} に読んだ値）`,
  };
}

const recordAt = (outageS: number, sent = 0): TaskRecord => {
  const b = backlog(outageS);
  return { outageS, read: b.read, kept: b.kept, dropped: b.dropped, sent };
};

/** The records of the described sequence (1 hour, restore, 4 days), used by the sheet. */
export const EXAMPLE_RECORDS: Readonly<Record<Task, TaskRecord>> = {
  short: recordAt(SHORT_H * 3600),
  restore: recordAt(SHORT_H * 3600, backlog(SHORT_H * 3600).kept),
  long: recordAt(LONG_H * 3600),
};

/** "1時間" / "4日（96時間）" / "97時間" for a span of whole hours. */
function hoursText(s: number): string {
  const h = s / 3600;
  return h % 24 === 0 ? `${h / 24}日（${h}時間）` : `${h}時間`;
}

/**
 * A task of 触る: its title, and the sentence shown once it is done. The sentence is written
 * from what the counts were when the learner did it (the clock can be pressed more than the
 * title asks), or from the described sequence when no record is given (the sheet).
 */
export function taskText(t: Task, rec: TaskRecord = EXAMPLE_RECORDS[t]): { title: string; done: string } {
  if (t === "short")
    return {
      title: `回線を切って、時計を ${SHORT_H}時間進める`,
      done: `切れていた ${hoursText(rec.outageS)}に読んだ値が、${SCENE_POINTS.length}点 × ${readsDuring(rec.outageS, SCENE_INTERVAL_S)}回 ＝ ${rec.kept}件、outbox にたまりました。読んだ回ごとに1件です。`,
    };
  if (t === "restore")
    return {
      title: "回線を戻す",
      done: `outbox の ${rec.sent}件を古い順に送り、API から受け取ったという返事が来た件から消しました。クラウドには、切れていた間の値が、読んだ時刻（gateway_ts）のまま並びます。この製品は1件ごとの印（Idempotency-Key）を付けて送るので、同じ1件が2回届いて API が 409 を返したときも、「届いた」として消します。`,
    };
  return {
    title: `もう一度切って、時計を ${LONG_H / 24}日（${LONG_H}時間）進める`,
    done: `${hoursText(rec.outageS)}に読んだのは ${rec.read}件ですが、outbox に残っているのは ${rec.kept}件です。${RETENTION_H}時間より古い ${rec.dropped}件は、送れないまま消えました。`,
  };
}

/** 「ことば」 of 触る. */
export const OUTBOX_WORDS: readonly [string, string][] = [
  ["1件", "1つの点を1回読んだ値です。1-8 で組んだ送るデータ1つ分です。"],
  [
    "保持期間",
    `送れないまま、ためておける長さです。この製品の既定は ${RETENTION_H}時間で、それより古い値は消えます。大きさの上限（既定 500 メガバイト）もあり、超えると古い値から消えます。`,
  ],
  ["送り直し", "回線が戻ると、ためた値を古い順に送ります。値の時刻は、読んだ時刻のままです（5-2）。"],
];

/** Shown when the three tasks are done (the 用語's word in a sentence, L-013). */
export const OUTBOX_DONE = `回線が切れても、読んだ値は1件ずつ outbox に残り、戻ると古い順に送られます。保持期間を超えた分は消えるので、長い工事の前は期間を確かめます。`;

/** Versions of the 予想: points, read interval, how long the line is down. */
export interface OutboxVariant {
  id: string;
  holdout?: boolean;
  points: number;
  intervalS: number;
  outageS: number;
}

export const OUTBOX_VARIANTS: readonly OutboxVariant[] = [
  { id: "6-2-a", points: 3, intervalS: 60, outageS: 20 * 60 },
  { id: "6-2-b", points: 2, intervalS: 600, outageS: 96 * 3600 },
  { id: "6-2-h", holdout: true, points: 4, intervalS: 300, outageS: 2 * 3600 },
];

/** "20分" / "2時間" / "4日". */
export function spanText(s: number): string {
  if (s % 86400 === 0) return `${s / 86400}日`;
  if (s % 3600 === 0) return `${s / 3600}時間`;
  return `${s / 60}分`;
}

/** The premise of 触る, under the 「ことば」. Its numbers differ from the 予想's, so it says so first. */
export const OUTBOX_PREMISE_LEAD = "問いとは条件が違います。";
export const OUTBOX_PREMISE = `ゲートウェイが AHU-1 の${SCENE_POINTS.map((p) => p.name).join("と")}を${spanText(SCENE_INTERVAL_S)}ごとに読み、値が変わらなくても毎回送ります。保持期間は ${RETENTION_H}時間です。時計のボタンは、回線が切れている間だけ押せます。`;

export function outboxVars(v: OutboxVariant): Record<string, string> {
  const b = outboxBacklog(v.points, v.intervalS, v.outageS, SCENE_RETENTION_S);
  const reads = readsDuring(v.outageS, v.intervalS);
  // Wrong answers: the latest item per point only, and, when nothing ages out, the reads of one point.
  const w2 = b.dropped > 0 ? b.read : reads;
  const answer =
    b.dropped > 0
      ? `約${b.kept}件です。読んだのは ${v.points}点 × ${reads}回 ＝ ${b.read}件ですが、${RETENTION_H}時間より古い ${b.dropped}件は、送れないまま消えます。ためておける期間には上限があります。`
      : `${b.kept}件です。${v.points}点 × ${reads}回で、読んだ値は1件ずつ outbox に残ります。回線が戻ると、古い値から順に送ります。`;
  return {
    p: String(v.points),
    e: spanText(v.intervalS),
    o: spanText(v.outageS),
    n: String(reads),
    right: String(b.kept),
    w1: String(v.points),
    w2: String(w2),
    answer: `${answer}次の画面で、件数が増えて減るのを見ましょう。`,
  };
}

/** The 触る screen as text for `npm run sheet`. */
export function outboxSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...OUTBOX_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${OUTBOX_PREMISE_LEAD}${OUTBOX_PREMISE}`,
    `ボタン: 「回線を切る」（押すと「回線を戻す」に変わる）・「${SHORT_H}時間進める」・「${LONG_H / 24}日進める」。`,
    "画面の数: outbox（いまためている件数）・クラウドが受けた（回線が戻ってから届いた件数）・消えた（保持期間を超えた件数）。outbox に値があるときは、いちばん古い1件といちばん新しい1件が出ます。最初はどれも 0件です。",
    "",
    "ためすこと（この順に数えます）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（その手順をためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. 「${taskText(k).done}」`),
    "",
    `3つとも終えると: 「${OUTBOX_DONE}」`,
  ].join("\n");
}

/** The stage figures of 予想 and 確認 as text (L-053). */
export function outboxSheetStage(v: OutboxVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      "- 値の道のり: ①センサー → ②制御盤 → ③ゲートウェイ（中に outbox）→ ④クラウド。区間C が切れている",
      `- ゲートウェイ: ${v.points}点を${spanText(v.intervalS)}ごとに読み、値が変わらなくても毎回送る`,
      `- 切れている間に読んだ回: ${readsDuring(v.outageS, v.intervalS)}回`,
      `- outbox の保持期間: ${RETENTION_H}時間（それより古い値は消す）`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    "- 値の道のり: 区間C（ゲートウェイ→クラウド）が、工事で数時間切れる",
    `- ゲートウェイ: AHU-1 の2点を${spanText(SCENE_INTERVAL_S)}ごとに読む`,
    `- outbox の保持期間: ${RETENTION_H}時間`,
  ].join("\n");
}
