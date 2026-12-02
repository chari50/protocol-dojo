import {
  changesPerCycle,
  firstCycle,
  OPC_CHANGE_EVERY_MS,
  OPC_MIN_SAMPLING_MS,
  type OpcCycle,
  type OpcSubSetup,
  revisedSampling,
  UA_ENDPOINT,
} from "../../../engine";

/**
 * Unit 2-9 「OPC UA の通知に入る値の数」: one point of the OPC UA server of 1-7・3-7
 * (opc.tcp://192.0.2.30:4840). CHP-2 (a chilled-water pump) is this unit's own. The server looks
 * at the point once per sampling interval, queues the values that changed, and sends the queue
 * in one notification per publishing interval (OPC 10000-4 §5.13.1.2・§5.13.1.5・§5.14.1.1).
 * Every count comes from src/engine/opcsub.ts.
 *
 * The term's word (Subscription) is never written before the 用語 step except once in the 確認's
 * 解説, listed with the distractors (L-358). 触る never lets the publishing interval be shorter
 * than the sampling interval: that is the 確認's scene (L-117).
 */

export const POINT = "CHP-2（冷水ポンプ）の吐出圧力";
export const QUEUE = 10;
const C = OPC_CHANGE_EVERY_MS;
const MIN = OPC_MIN_SAMPLING_MS;

// ---------------------------------------------------------------- 予想

export interface OpcVariant {
  id: string;
  holdout?: boolean;
  samplingMs: number;
  publishingMs: number;
}

export const OPC_VARIANTS: readonly OpcVariant[] = [
  { id: "2-9-a", samplingMs: 250, publishingMs: 1000 },
  { id: "2-9-b", samplingMs: 200, publishingMs: 1000 },
  { id: "2-9-h", holdout: true, samplingMs: 250, publishingMs: 1500 },
];

export const setupOf = (
  v: Pick<OpcVariant, "samplingMs" | "publishingMs">,
  queueSize = QUEUE,
): OpcSubSetup => ({
  samplingMs: v.samplingMs,
  queueSize,
  publishingMs: v.publishingMs,
  changeEveryMs: C,
  minSamplingMs: MIN,
});

const ms = (t: number) => `${t}ms`;
const pcs = (n: number) => `${n}個`;

/** The 予想 answer and its two near misses (both ends counted; every change, up to the queue). */
export function opcCounts(v: OpcVariant): { right: number; ends: number; changes: number } {
  const right = firstCycle(setupOf(v)).sent.length;
  return { right, ends: right + 1, changes: Math.min(QUEUE, changesPerCycle(v.publishingMs, C)) };
}

export function opcVars(v: OpcVariant): Record<string, string> {
  const cyc = firstCycle(setupOf(v));
  const { right, ends, changes } = opcCounts(v);
  const next = v.publishingMs + v.samplingMs / 2;
  return {
    s: String(v.samplingMs),
    p: String(v.publishingMs),
    q: String(QUEUE),
    c: String(C),
    right: pcs(right),
    w1: pcs(ends),
    w2: pcs(changes),
    answer: `${pcs(right)}です。サーバーがこの点の値を見るのは、0ms から数えて ${cyc.sampled.map(ms).join("・")} の${right}回です（${ms(next)} に見る値は、次の通知に入ります）。値は ${ms(C)} ごとに変わるので、${right}回とも前に見た値と違い、${right}個ともキューに入ります。キューには ${pcs(QUEUE)}まで入るので、捨てる値はありません。${ms(C)}〜${ms(v.publishingMs)} に値は ${changesPerCycle(v.publishingMs, C)}回変わりますが、サーバーが見なかった変化はキューに入らず、届きません。通知の時刻（0ms と ${ms(v.publishingMs)}）に値を見ることはないので、${pcs(ends)}にもなりません。次の画面で、間隔とキューの大きさを変えてみましょう。`,
  };
}

// ---------------------------------------------------------------- 触る

/** The values the knobs step through. Publishing is never below sampling (that is the 確認). */
export const SAMPLING_STEPS: readonly number[] = [100, 200, 250, 500];
export const QUEUE_STEPS: readonly number[] = [1, 2, 5, 10];
export const PUBLISH_STEPS: readonly number[] = [1000, 2000];
export const START_PUBLISH = 1000;

export type Knob = "sampling" | "queue" | "publishing";
export const KNOBS: readonly Knob[] = ["sampling", "queue", "publishing"];
export const KNOB_STEPS: Readonly<Record<Knob, readonly number[]>> = {
  sampling: SAMPLING_STEPS,
  queue: QUEUE_STEPS,
  publishing: PUBLISH_STEPS,
};
export const KNOB_LABEL: Readonly<Record<Knob, string>> = {
  sampling: "頼むサンプリング間隔",
  queue: "キューの大きさ",
  publishing: "通知の間隔",
};
export const knobText = (k: Knob, x: number) => (k === "queue" ? pcs(x) : ms(x));

export const TASKS = ["queue1", "revised", "overflow"] as const;
export type Task = (typeof TASKS)[number];

export interface OpcSim {
  sampling: number;
  queue: number;
  publishing: number;
  done: Task[];
}

export const startOf = (v: OpcVariant) => ({
  sampling: v.samplingMs,
  queue: QUEUE,
  publishing: START_PUBLISH,
});

export function cycleOf(sim: Pick<OpcSim, "sampling" | "queue" | "publishing">): OpcCycle {
  return firstCycle({
    samplingMs: sim.sampling,
    queueSize: sim.queue,
    publishingMs: sim.publishing,
    changeEveryMs: C,
    minSamplingMs: MIN,
  });
}

function reached(k: Task, sim: Pick<OpcSim, "sampling" | "queue" | "publishing">): boolean {
  const c = cycleOf(sim);
  if (k === "queue1") return sim.queue === 1 && c.sampled.length > 1;
  if (k === "revised") return revisedSampling(sim.sampling, MIN) !== sim.sampling;
  return sim.queue > 1 && c.dropped.length > 0;
}

/** The scene from `set` actions (read defensively). */
export function opcSim(v: OpcVariant, actions: readonly Record<string, unknown>[]): OpcSim {
  const sim = { ...startOf(v) };
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action !== "set" || !KNOBS.includes(a.knob as Knob)) continue;
    const k = a.knob as Knob;
    const x = a.to;
    if (typeof x !== "number" || !KNOB_STEPS[k].includes(x)) continue;
    sim[k] = x;
    for (const t of TASKS) if (!done.includes(t) && reached(t, sim)) done.push(t);
  }
  return { ...sim, done };
}

export function taskText(k: Task): { title: string; done: string } {
  if (k === "queue1")
    return {
      title: "キューの大きさを 1個 にする",
      done: "通知に入ったのは、最後に見た値の1つでした。それより前に見た値は捨てられ、クライアントには届きません。キューが 1個 のときは、いつも最新の1つに置き換わる決まりなので、値が欠けたことを示す印（Overflow）は付けません。印は、キューが 2個 以上のときだけ付きます。",
    };
  if (k === "revised")
    return {
      title: `サンプリング間隔に ${ms(SAMPLING_STEPS[0] ?? 0)} を頼む`,
      done: `${ms(SAMPLING_STEPS[0] ?? 0)} を頼むと、サーバーは ${ms(revisedSampling(SAMPLING_STEPS[0] ?? 0, MIN))} を返しました。この点は ${ms(MIN)} より短い間隔では見ない、とサーバーが決めているからです。クライアントは返ってきた間隔を確かめ、頼んだ間隔と違えば、キューの大きさや通知の間隔をそれに合わせて決め直します。`,
    };
  return {
    title: `キューの大きさを 2個 か 5個 にして、1回の通知のあいだに値を見る回数をキューより多くする（たとえばキュー 2個・サンプリング ${ms(250)}・通知 ${ms(1000)}）`,
    done: "入りきらない値は、古いほうから捨てられました。残った値のうち、いちばん古い値に、値が欠けたことを示す印（Overflow）が付きました。",
  };
}

export const OPC_DONE =
  "3つをためしました。サーバーが見た値のうち、キューから捨てられた値は、クライアントに届きませんでした。";

/** 「ことば」 of 触る: [word, what it is]. */
export const OPC_WORDS: readonly [string, string][] = [
  [
    "Publish 要求",
    "クライアントが、通知を受け取る前に、サーバーへ出しておく「次の通知をください」という要求です。サーバーは、通知の間隔が来ると、出ている要求に応える形で通知を送ります。出ている要求がないときは、送らずに待ちます（長く要求が来ないと、サーバーはこの仕組みごと消します）。",
  ],
  [
    "サンプリング間隔",
    "サーバーが、この点の値を見る間隔です（Sampling Interval）。クライアントが頼み、サーバーは実際に使う間隔を返します（revisedSamplingInterval）。",
  ],
  [
    "キューの大きさ",
    "見た値のうち前と違う値を、次の通知までためておける数です（QueueSize）。この場面では、いっぱいになると古い値から捨てます。",
  ],
  [
    "通知の間隔",
    "たまった値を、まとめて1回の通知で送る間隔です（Publishing Interval）。通知の間隔は点ごとではなく、点をまとめて送る単位ごとに1つ決めます。",
  ],
];

export const premiseOf = (v: OpcVariant) =>
  `問いと同じ ${POINT}です。値は ${ms(C)} ごとに変わります。サーバーは、この点を ${ms(MIN)} より短い間隔では見ません。最初の設定は、サンプリング間隔 ${ms(v.samplingMs)}・キュー ${pcs(QUEUE)}・通知の間隔 ${ms(START_PUBLISH)} です。下の図は、0ms から最初の通知の時刻（${ms(START_PUBLISH)}）までに見て、最初の通知に入る値です。値を見る時刻は、問いと同じく間隔の半分ずらしています。`;

// ---------------------------------------------------------------- 確認

export const CHECK_FACTS: readonly string[] = [
  `サーバー ${UA_ENDPOINT} の CHP-2 の流量`,
  "取りたいもの: 100ms ごとの値",
  "サーバーが示すこの点の最小のサンプリング間隔: 100ms",
  "今の設定: Sampling Interval 1000ms・QueueSize 1・Publishing Interval 1000ms",
];

// ---------------------------------------------------------------- sheet

export const predictLines = (v: OpcVariant): string[] => [
  `点: ${UA_ENDPOINT} の ${POINT}。値は ${ms(C)} ごとに変わる（どの2回を見比べても違う値）`,
  `サンプリング間隔: ${ms(v.samplingMs)}（サーバーは、通知の ${ms(v.samplingMs / 2)} あとから ${ms(v.samplingMs)} ごとに値を見る）`,
  `キュー: ${pcs(QUEUE)}まで（見た値が前と違えば入れる。いっぱいなら古い値から捨てる）`,
  `通知の間隔: ${ms(v.publishingMs)}（キューの中身を、まとめて1回の通知で送る）`,
  "数え方: ある通知から次の通知までに見た値が、次の通知に入る。値を見る時刻は、通知の時刻とも、値が変わる時刻とも重ならない",
];

export function opcSheetStage(v: OpcVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）:", "", ...predictLines(v).map((l) => `- ${l}`)].join("\n");
  return ["画面の図（確認の上に出ます）:", "", ...CHECK_FACTS.map((l) => `- ${l}`)].join("\n");
}

export function opcSheetTouch(v: OpcVariant = OPC_VARIANTS[0] as OpcVariant): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...OPC_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${premiseOf(v)}`,
    "",
    `画面の上: ${KNOBS.map((k) => `${KNOB_LABEL[k]}（${KNOB_STEPS[k].map((x) => knobText(k, x)).join("・")}）`).join("・")}を −／＋ で変えるつまみ。下に、サーバーが返したサンプリング間隔、最初の通知までに値を見た時刻（通知に入った値・捨てた値・印の付いた値の区別つき）、通知に入った値の数・捨てた値の数・印の有無が出ます。最初の状態は、どのためすことにも当たりません。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 3つを終えると: 「${OPC_DONE}」`,
  ].join("\n");
}
