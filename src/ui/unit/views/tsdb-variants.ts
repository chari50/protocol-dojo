import {
  closedRangeCount,
  DAY_MIN,
  dayReadMinutes,
  dayRecords,
  hhmm,
  latestTableCount,
  rangeCount,
  rangeMinutes,
  sampleTemp,
} from "../../../engine";

/**
 * Unit 7-1 「昨日の13時〜14時を取り出す」: a day of 還気温度 reads (AHU-1.RA-T, as in 1-8・3-1・6-2)
 * kept in the cloud. The learner sets a time range and picks where it is kept: the cloud DB, which
 * keeps one record per read with its time, or a latest-value table, which keeps one entry per point
 * and overwrites it (as facility-point-gateway's dashboard values do, src/gateway/latest.py).
 * Every count comes from src/engine/tsdb.ts; the range is [start, stop) as InfluxDB's Flux range()
 * (the stop is left out).
 */

/** The 触る scene: AHU-1's 還気温度, read every 10 minutes all yesterday. */
export const SCENE_TAG = "AHU-1.RA-T";
export const SCENE_NAME = "還気温度";
export const SCENE_INTERVAL_MIN = 10;
export const SCENE_DATE = "2026-11-30";

export type Store = "db" | "latest";
export const STORES: readonly Store[] = ["db", "latest"];
export const STORE_LABEL: Readonly<Record<Store, string>> = {
  db: "クラウドの DB",
  latest: "最新値の表",
};

/** Range limits in whole hours. */
export const START_H = 9;
export const STOP_H = 10;

export interface TsdbSim {
  store: Store;
  startH: number;
  stopH: number;
  /** Tasks done (any order), by key. */
  done: Task[];
}

/** The things to try in 触る. */
export const TASKS = ["hour", "latest", "day"] as const;
export type Task = (typeof TASKS)[number];

/** The state each task asks for. */
export const TASK_GOAL: Readonly<Record<Task, { store: Store; startH: number; stopH: number }>> = {
  hour: { store: "db", startH: 13, stopH: 14 },
  latest: { store: "latest", startH: 13, stopH: 14 },
  day: { store: "db", startH: 0, stopH: 24 },
};

const clampH = (h: number) => Math.max(0, Math.min(24, h));

/** The scene from `store` and `range` actions (read defensively). */
export function tsdbSim(actions: readonly Record<string, unknown>[]): TsdbSim {
  let store: Store = "db";
  let startH = START_H;
  let stopH = STOP_H;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "store" && (a.store === "db" || a.store === "latest")) store = a.store;
    else if (
      a.action === "range" &&
      typeof a.start === "number" &&
      typeof a.stop === "number" &&
      Number.isInteger(a.start) &&
      Number.isInteger(a.stop) &&
      clampH(a.start) === a.start &&
      clampH(a.stop) === a.stop &&
      a.start < a.stop
    ) {
      startH = a.start;
      stopH = a.stop;
    } else continue;
    for (const k of TASKS) {
      const g = TASK_GOAL[k];
      if (!done.includes(k) && g.store === store && g.startH === startH && g.stopH === stopH) done.push(k);
    }
  }
  return { store, startH, stopH, done };
}

/** The next range when one end moves by `by` hours, or null when it cannot. */
export function moveRange(
  sim: TsdbSim,
  end: "start" | "stop",
  by: number,
): { start: number; stop: number } | null {
  const start = end === "start" ? sim.startH + by : sim.startH;
  const stop = end === "stop" ? sim.stopH + by : sim.stopH;
  if (start < 0 || stop > 24 || start >= stop) return null;
  return { start, stop };
}

/** What the query returns now: the read minutes, from the engine. */
export function queryMinutes(store: Store, startH: number, stopH: number): number[] {
  const from = startH * 60;
  const to = stopH * 60;
  if (store === "db") return rangeMinutes(SCENE_INTERVAL_MIN, from, to);
  const reads = dayReadMinutes(SCENE_INTERVAL_MIN);
  const last = reads[reads.length - 1] ?? 0;
  return latestTableCount(1, SCENE_INTERVAL_MIN, from, to) ? [last] : [];
}

export const queryCount = (store: Store, startH: number, stopH: number): number =>
  store === "db"
    ? rangeCount(1, SCENE_INTERVAL_MIN, startH * 60, stopH * 60)
    : latestTableCount(1, SCENE_INTERVAL_MIN, startH * 60, stopH * 60);

/** The last read of the day (what the latest-value table holds). */
export const LAST_READ = (() => {
  const r = dayReadMinutes(SCENE_INTERVAL_MIN);
  return r[r.length - 1] ?? 0;
})();

export const rowText = (m: number): string => `${hhmm(m)}  ${sampleTemp(m).toFixed(1)}℃`;

/** The rows shown for a result: all when few, else the first three, a gap and the last. */
export function shownRows(minutes: readonly number[]): (number | null)[] {
  if (minutes.length <= 6) return [...minutes];
  return [...minutes.slice(0, 3), null, minutes[minutes.length - 1] ?? 0];
}

const HOUR = TASK_GOAL.hour;
const HOUR_N = queryCount("db", HOUR.startH, HOUR.stopH);
const HOUR_MIN = rangeMinutes(SCENE_INTERVAL_MIN, HOUR.startH * 60, HOUR.stopH * 60);
const DAY_N = dayRecords(1, SCENE_INTERVAL_MIN);
const range = (g: { startH: number; stopH: number }) => `${hhmm(g.startH * 60)}〜${hhmm(g.stopH * 60)}`;

/** Title and the text shown once each task is done. */
export function taskText(k: Task): { title: string; done: string } {
  if (k === "hour")
    return {
      title: `${STORE_LABEL.db}から、${range(HOUR)} を取り出す`,
      done: `${HOUR_N}件でした。${hhmm(HOUR_MIN[0] ?? 0)} から ${hhmm(HOUR_MIN[HOUR_MIN.length - 1] ?? 0)} まで、読んだ回ごとに1件ずつ残っています。${hhmm(HOUR.stopH * 60)} に読んだ1件は、次の ${range({ startH: HOUR.stopH, stopH: HOUR.stopH + 1 })} に入ります。`,
    };
  if (k === "latest") {
    const g = TASK_GOAL.latest;
    return {
      title: `${STORE_LABEL.latest}で、同じ ${range(g)} を取り出す`,
      done: `${queryCount("latest", g.startH, g.stopH)}件でした。最新値の表は、昨日の終わりの時点で、最後に読んだ ${hhmm(LAST_READ)} の値と時刻を1組だけ持っています。${range(g)} に入る時刻の値はありません。`,
    };
  }
  const g = TASK_GOAL.day;
  return {
    title: `${STORE_LABEL.db}から、1日分の ${range(g)} を取り出す`,
    done: `${DAY_N}件でした。${SCENE_INTERVAL_MIN}分ごとに読んだ回の数と同じです。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const TSDB_WORDS: readonly [string, string][] = [
  [
    STORE_LABEL.db,
    "ゲートウェイが送った1件を、受け取るたびに足していく置き場です。1件には tag_name・value・unit・quality と、読んだ時刻（json_v1 の timestamp。1-8 では gateway_ts と呼びました。同じものです）が入ります。",
  ],
  [
    STORE_LABEL.latest,
    "点ごとに1つの欄を持ち、新しい値が来るたびに上書きする表です。ゲートウェイの値の画面（dashboard）も、点ごとに最新の値を1つだけ持ちます。",
  ],
  [
    "取り出す範囲",
    "始めの時刻ちょうどに読んだ値は入り、終わりの時刻ちょうどに読んだ値は入りません。13:00〜14:00 と 14:00〜15:00 で、同じ値を2回数えないためです。",
  ],
];

export const TSDB_DONE =
  "3つをためしました。時刻の列で範囲を決めると、その時間に読んだ値だけを取り出せました。最新値の表には、読んだ回ごとの値が残りません。この単元のクラウドでは、値をためる先に時系列DBを置いています。";

// ---------------------------------------------------------------- 予想

export interface TsdbVariant {
  id: string;
  holdout?: boolean;
  /** Read interval in minutes. */
  interval: number;
  /** The range asked, "HH:MM". */
  from: string;
  to: string;
}

export const TSDB_VARIANTS: readonly TsdbVariant[] = [
  { id: "7-1-a", interval: 10, from: "13:00", to: "14:00" },
  { id: "7-1-b", interval: 5, from: "13:00", to: "14:00" },
  { id: "7-1-h", holdout: true, interval: 1, from: "13:00", to: "13:10" },
];

const min = (t: string) => {
  const [h = "0", m = "0"] = t.split(":");
  return Number(h) * 60 + Number(m);
};

export const variantCount = (v: TsdbVariant): number => rangeCount(1, v.interval, min(v.from), min(v.to));

export function tsdbVars(v: TsdbVariant): Record<string, string> {
  const right = variantCount(v);
  const day = dayRecords(1, v.interval);
  const first = rangeMinutes(v.interval, min(v.from), min(v.to));
  return {
    e: `${v.interval}分`,
    from: v.from,
    to: v.to,
    right: String(right),
    w1: "1",
    w2: String(day),
    w3: String(closedRangeCount(1, v.interval, min(v.from), min(v.to))),
    answer: `${right}件です。クラウドの DB は、読んだ回ごとに時刻と値を1件ずつ残すので、1日で ${day}件たまります。時刻の列で ${v.from}〜${v.to} を決めると、${hhmm(first[0] ?? 0)}〜${hhmm(first[first.length - 1] ?? 0)} に読んだ ${right}件が出ます。${v.to} ちょうどに読んだ値は、次の範囲に入ります。次の画面で、取り出す範囲と置き場を変えてみましょう。`,
  };
}

// ---------------------------------------------------------------- 確認

/** The 確認's scene (the same numbers as the question). */
export const CHECK_SCENE = {
  interval: 10,
  cutFrom: "13:00",
  cutTo: "15:00",
  arrived: "15:00 すぎ",
  ask: { from: "13:00", to: "14:00" },
} as const;

export const CHECK_HOUR_COUNT = rangeCount(1, CHECK_SCENE.interval, min("13:00"), min("14:00"));

// ---------------------------------------------------------------- sheet

/** The rule of the range, said under the 予想's day bar (the 予想 counts with it). */
export const rangeRule = (to: string) => `${to} ちょうどに読んだ値は入れない`;

/** The day bar of the figures, as text. */
export const dayBarText = (from: string, to: string) =>
  `1日の時刻の帯（00:00〜24:00）に、${from}〜${to} の範囲だけ印が付いています（値の点は出ていません）。図の下の文: 「取り出す範囲: ${from}〜${to}（${rangeRule(to)}）」`;

export function tsdbSheetStage(v: TsdbVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- AHU-1 の${SCENE_NAME}（${SCENE_TAG}）: ${v.interval}分ごとに読み、値が変わらなくても毎回クラウドへ送る`,
      `- クラウドの DB: 昨日（${SCENE_DATE}）の1日分をためた（時刻は日本時間）`,
      `- ${dayBarText(v.from, v.to)}`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    `- 1日の時刻の帯（00:00〜24:00）に、昨日、回線が切れていた時間 ${CHECK_SCENE.cutFrom}〜${CHECK_SCENE.cutTo} の印が付いています。`,
  ].join("\n");
}

/** The 触る screen as text for `npm run sheet`. */
export function tsdbSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...TSDB_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の上: AHU-1 の${SCENE_NAME}（${SCENE_TAG}）を ${SCENE_INTERVAL_MIN}分ごとに読んだ、昨日（${SCENE_DATE}）の1日分。置き場（${STORES.map((s) => STORE_LABEL[s]).join("／")}）を選ぶボタンと、取り出す範囲の始め・終わりを1時間ずつ動かす −／＋ があります。最初は ${STORE_LABEL.db}・${hhmm(START_H * 60)}〜${hhmm(STOP_H * 60)}。その下に、取り出した件数と、取り出した値（時刻と温度。多いときは初めの3件と最後の1件）が出ます。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 3つを終えると: 「${TSDB_DONE}」`,
  ].join("\n");
}

export const DAY_HOURS = DAY_MIN / 60;
