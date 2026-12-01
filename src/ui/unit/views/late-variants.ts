import {
  arrivalMinute,
  arrivedBy,
  hhmm,
  hourReads,
  type Job,
  type LateScene,
  lateReads,
  meanOf,
  minuteOf,
  runsFor,
  savedMean,
} from "../../../engine";

/**
 * Unit 7-3 「遅れて届いた点」: the line to the cloud is down for a while, the values read in the
 * meantime wait in the outbox, and they arrive after it comes back. The cloud puts them at their
 * read time (7-1), but an hourly mean that a job already computed and saved stays as it was
 * unless a later run computes that hour again. The learner moves the clock and switches the job
 * between "the hour that just ended, once" and "the last three hours, every hour". Every count
 * and mean comes from src/engine/late.ts.
 */

/** The 触る scene: AHU-1's 給気温度 (AHU-1.SA-T, as 3-1・6-2・7-2), read every 10 minutes. */
export const SCENE_TAG = "AHU-1.SA-T";
export const SCENE_NAME = "給気温度";
export const SCENE: LateScene = {
  intervalMin: 10,
  hourMin: minuteOf("13:00"),
  cutFrom: minuteOf("13:25"),
  cutTo: minuteOf("15:00"),
};
/**
 * Made-up values of the scene (℃): the supply air warmed up from about 13:30. Only shown; the
 * counts never depend on them, and the means come from meanOf.
 */
export const SCENE_VALUES: Readonly<Record<number, number>> = {
  780: 16.2,
  790: 16.4,
  800: 16.3,
  810: 17.8,
  820: 18.4,
  830: 18.9,
};
const valueAt = (m: number): number => {
  const v = SCENE_VALUES[m];
  if (v === undefined) throw new RangeError(`値のない時刻 ${m}`);
  return v;
};

/** The job: every hour at :10. */
export const JOB_OFFSET_MIN = 10;
export type JobKey = "once" | "redo";
export const JOB_KEYS: readonly JobKey[] = ["once", "redo"];
export const JOBS: Readonly<Record<JobKey, Job>> = {
  once: { offsetMin: JOB_OFFSET_MIN, lookbackH: 1 },
  redo: { offsetMin: JOB_OFFSET_MIN, lookbackH: 3 },
};
export const JOB_LABEL: Readonly<Record<JobKey, string>> = {
  once: "前の1時間を1回",
  redo: "毎時、直前の3時間を計算し直す",
};

/** The clock positions. */
export const CLOCKS: readonly string[] = ["14:10", "15:30"];

export interface LateSim {
  job: JobKey;
  clock: string;
  done: Task[];
}

/** The last run that computes 13時台 under 「毎時、直前の3時間」 (14:10・15:10・16:10). */
const LAST_REDO = hhmm(runsFor(SCENE.hourMin, JOBS.redo).at(-1) ?? 0);

/** How the gateway sends, in the 予想's figure: no reading waits unless the line is down. */
export const SEND_NOW = "読んだ値はすぐ送る（回線が切れている間は outbox にためる）";

/** The first settings, chosen so that no task is done before the learner acts. */
export const START: { job: JobKey; clock: string } = { job: "redo", clock: "14:10" };

export const TASKS = ["once-early", "once-late", "redo-late"] as const;
export type Task = (typeof TASKS)[number];
export const TASK_GOAL: Readonly<Record<Task, { job: JobKey; clock: string }>> = {
  "once-early": { job: "once", clock: "14:10" },
  "once-late": { job: "once", clock: "15:30" },
  "redo-late": { job: "redo", clock: "15:30" },
};

/** The scene from `job` and `clock` actions (read defensively). */
export function lateSim(actions: readonly Record<string, unknown>[]): LateSim {
  let { job, clock } = START;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "job" && JOB_KEYS.includes(a.job as JobKey)) job = a.job as JobKey;
    else if (a.action === "clock" && typeof a.clock === "string" && CLOCKS.includes(a.clock)) clock = a.clock;
    else continue;
    for (const k of TASKS) {
      const g = TASK_GOAL[k];
      if (!done.includes(k) && g.job === job && g.clock === clock) done.push(k);
    }
  }
  return { job, clock, done };
}

export interface LateRow {
  read: string;
  value: number;
  /** When the cloud received it, or null while it is still in the outbox. */
  received: string | null;
  late: boolean;
}

/** The hour's reads as the screen shows them at `clock`. */
export function rowsAt(clock: string): LateRow[] {
  const at = minuteOf(clock);
  return hourReads(SCENE).map((m) => {
    const arr = arrivalMinute(m, SCENE.cutFrom, SCENE.cutTo);
    const late = arr > m;
    return {
      read: hhmm(m),
      value: valueAt(m),
      received: arr <= at ? (late ? `${hhmm(arr)}（回線が戻ってすぐ）` : hhmm(arr)) : null,
      late,
    };
  });
}

export interface Saved {
  mean: number;
  count: number;
  at: string;
}

/** What the hourly table holds for 13時台 at `clock`, or null before the first run. */
export function savedAt(job: JobKey, clock: string): Saved | null {
  const s = savedMean(SCENE, JOBS[job], minuteOf(clock));
  if (!s || s.reads.length === 0) return null;
  return { mean: meanOf(s.reads.map(valueAt)), count: s.reads.length, at: hhmm(s.computedAt) };
}

/** Reads of the hour in the DB at `clock`. */
export const inDbAt = (clock: string): number => arrivedBy(SCENE, minuteOf(clock)).length;

const HOUR_N = hourReads(SCENE).length;
const LATE = lateReads(SCENE).map(hhmm);
const range = (xs: readonly string[]) => (xs.length > 1 ? `${xs[0]}〜${xs[xs.length - 1]}` : (xs[0] ?? ""));

const must = (s: Saved | null): Saved => {
  if (!s) throw new Error("late: no saved mean");
  return s;
};

/** Title and the text shown once each task is done. */
export function taskText(k: Task): { title: string; done: string } {
  const g = TASK_GOAL[k];
  const title = `「${JOB_LABEL[g.job]}」で、時計を ${g.clock} にする`;
  const s = must(savedAt(g.job, g.clock));
  if (k === "once-early")
    return {
      title,
      done: `13時台の平均は、${s.at} に ${s.count}件から出した ${s.mean}℃ でした。${range(LATE)} に読んだ値は、まだ outbox の中です。`,
    };
  if (k === "once-late")
    return {
      title,
      done: `DB には13時台の ${inDbAt(g.clock)}件がそろい、遅れた値も読んだ時刻の位置に入りました。表の平均は、${s.at} に ${s.count}件から出した ${s.mean}℃ のままです。`,
    };
  return {
    title,
    done: `${s.at} の回が13時台をもう一度計算し、平均は ${s.count}件から出した ${s.mean}℃ に変わりました。この13時台は ${LAST_REDO} の回でも、もう一度計算されます。`,
  };
}

const FINAL = must(savedAt("redo", "15:30"));
export const LATE_DONE = `3つをためしました。遅れて届いた値は、DB には読んだ時刻の位置に入っても、先に保存した平均には入りませんでした。平均が ${FINAL.count}件の値に変わったのは、届いたあとの回がその時間を計算したときです。`;

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const LATE_WORDS: readonly [string, string][] = [
  [
    "集計の処理",
    `クラウドの中で、毎時${JOB_OFFSET_MIN}分に動き、前の時間に読んだ値の平均を出して、1時間ごとの平均の表に保存する処理です。日報や1時間ごとのグラフは、この表を読みます。`,
  ],
  [
    "集計の作り",
    `「${JOB_LABEL.once}」は、終わったばかりの1時間を1回だけ計算します。「${JOB_LABEL.redo}」は、毎時の回ごとに前の3時間をまとめて計算し、表の値を書き換えます。`,
  ],
  [
    "クラウドが受けた",
    "received_ts（5-2）です。DB の時刻の列には、読んだ時刻（gateway_ts）を入れています（7-1）。",
  ],
];

export const PREMISE = `問いとは別の日の、給気温度の場面です。${hhmm(SCENE.cutFrom)} に回線が切れ、${hhmm(SCENE.cutTo)} に戻りました。給気温度は 13:30 ごろから上がっていました。`;

// ---------------------------------------------------------------- 予想

export interface LateVariant {
  id: string;
  holdout?: boolean;
  /** Read interval, minutes. */
  interval: number;
  /** When the line went down, "HH:MM". */
  cutFrom: string;
}

/** The line comes back at 15:00 and the table is looked at 15:30 in every version. */
export const PREDICT_CUT_TO = "15:00";
export const PREDICT_CLOCK = "15:30";

export const LATE_VARIANTS: readonly LateVariant[] = [
  { id: "7-3-a", interval: 10, cutFrom: "13:35" },
  { id: "7-3-b", interval: 10, cutFrom: "13:15" },
  { id: "7-3-h", holdout: true, interval: 5, cutFrom: "13:25" },
];

export const variantScene = (v: LateVariant): LateScene => ({
  intervalMin: v.interval,
  hourMin: minuteOf("13:00"),
  cutFrom: minuteOf(v.cutFrom),
  cutTo: minuteOf(PREDICT_CUT_TO),
});

export function variantCount(v: LateVariant): number {
  const s = savedMean(variantScene(v), JOBS.once, minuteOf(PREDICT_CLOCK));
  if (!s) throw new Error("late: not computed");
  return s.reads.length;
}

export function lateVars(v: LateVariant): Record<string, string> {
  const sc = variantScene(v);
  const right = variantCount(v);
  const all = hourReads(sc).length;
  const late = lateReads(sc).map(hhmm);
  const onTime = hourReads(sc)
    .filter((m) => !lateReads(sc).includes(m))
    .map(hhmm);
  const run = hhmm(sc.hourMin + 60 + JOB_OFFSET_MIN);
  return {
    e: `${v.interval}分`,
    cut: v.cutFrom,
    right: String(right),
    w1: String(all),
    w2: String(late.length),
    answer: `${right}件です。13時台の平均は ${run} に1回出して保存しました。そのとき届いていたのは、回線が切れる前に読んだ ${range(onTime)} の ${right}件です。${range(late)} に読んだ ${late.length}件は ${PREDICT_CUT_TO} すぎに届き、DB には読んだ時刻の位置に入りましたが、保存した平均は計算し直していないので、${PREDICT_CLOCK} に見ても ${right}件分のままです（13時台に読んだのは ${all}件）。次の画面で、時計と集計の作りを変えてみましょう。`,
  };
}

// ---------------------------------------------------------------- 確認

/** The 確認's scene: the line down 13:15〜15:30, the job moved to :50. */
export const CHECK_SCENE: LateScene = {
  intervalMin: 10,
  hourMin: minuteOf("13:00"),
  cutFrom: minuteOf("13:15"),
  cutTo: minuteOf("15:30"),
};
export const CHECK_OFFSET_MIN = 50;
export const CHECK_RUN = hhmm(CHECK_SCENE.hourMin + 60 + CHECK_OFFSET_MIN);
/** Reads behind the mean saved at :50 (from the engine), and the late ones. */
export const CHECK_SAVED = (() => {
  const s = savedMean(CHECK_SCENE, { offsetMin: CHECK_OFFSET_MIN, lookbackH: 1 }, minuteOf("16:00"));
  if (!s) throw new Error("late: check not computed");
  return s.reads.length;
})();
export const CHECK_LATE = lateReads(CHECK_SCENE).length;

// ---------------------------------------------------------------- sheet

export const cutCaption = (from: string, to: string) => `回線が切れていた時間: ${from}〜${to}`;

export function lateSheetStage(v: LateVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- AHU-1 の還気温度（AHU-1.RA-T）: ${v.interval}分ごとに読み、読んだ時刻（gateway_ts）を付けて送る。${SEND_NOW}`,
      `- クラウド: 値は読んだ時刻の位置に DB へ入れる。毎時${JOB_OFFSET_MIN}分に、前の1時間の平均を1回だけ出して、1時間ごとの平均の表に保存する`,
      `- 1日の時刻の帯（00:00〜24:00）に印。図の下の文: 「${cutCaption(v.cutFrom, PREDICT_CUT_TO)}（その間の値は ${PREDICT_CUT_TO} すぎに outbox から届いた）」（値の点は出ていません）`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    `- 1日の時刻の帯（00:00〜24:00）に印。図の下の文: 「${cutCaption(hhmm(CHECK_SCENE.cutFrom), hhmm(CHECK_SCENE.cutTo))}」`,
  ].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function lateSheetTouch(): string {
  const at = (c: string) =>
    rowsAt(c)
      .map((r) => `${r.read} ${r.value}℃ 受けた: ${r.received ?? "（まだ outbox）"}`)
      .join(" ／ ");
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...LATE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${PREMISE}`,
    "",
    `画面の上: AHU-1 の${SCENE_NAME}（${SCENE_TAG}）を ${SCENE.intervalMin}分ごとに読んだ13時台の ${HOUR_N}件の表（読んだ時刻・値・クラウドが受けた時刻）と、1時間ごとの平均の表にある13時台の平均。時計（${CLOCKS.join("／")}）と集計の作り（${JOB_KEYS.map((k) => JOB_LABEL[k]).join("／")}）を選ぶボタンがあります。最初は時計 ${START.clock}・「${JOB_LABEL[START.job]}」。最初の状態は、どのためすことにも当たりません。`,
    `- 時計 ${CLOCKS[0]} の表: ${at(CLOCKS[0] ?? "")}`,
    `- 時計 ${CLOCKS[1]} の表: ${at(CLOCKS[1] ?? "")}`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 3つを終えると: 「${LATE_DONE}」`,
  ].join("\n");
}
