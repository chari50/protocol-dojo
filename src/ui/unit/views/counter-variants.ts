import {
  advance,
  COUNTER32_MAX,
  rawDelta,
  restarted,
  uptimeTicks,
  wrapDelta,
  wrapDeltaOffByOne,
} from "../../../engine";

/**
 * Unit 4-8: two values that count up and go back to 0. The 予想 asks for the energy used in an
 * hour across PM-9's wrap (its datasheet: 0〜999999 kWh). 触る advances PM-9 (the meter of 5-5,
 * 192.0.2.39) and UPS-1's received-bytes Counter32 (the UPS of 1-7・3-8, 192.0.2.40, sysUpTime.0
 * 8640000 at the start as in 3-8), past a wrap and across a restart, and shows each difference
 * with sysUpTime. Every number comes from src/engine/counter.ts.
 *
 * Product facts (facility-point-gateway): it sends the value read (× scale + offset) and
 * computes no difference (mapping.py); devclock.py reads sysUpTime.0 when
 * health.device_clock_check_s is set and devicehealth.py record_uptime() calls a drop a
 * restart, which runner.py logs and audits. Kept to the words panel and the product card.
 */

/** A minus sign that reads as one in Japanese text (U+2212), and a plus on differences. */
export const fmt = (n: number): string => (n < 0 ? `−${String(-n)}` : String(n));
export const signed = (n: number): string => (n < 0 ? `−${String(-n)}` : `+${String(n)}`);
/** Display only: digits in threes (4,294,967,296). Checks against the engine use the plain number. */
export const grouped = (n: number): string => {
  const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 ? `−${s}` : s;
};
export const signedGrouped = (n: number): string => (n < 0 ? grouped(n) : `+${grouped(n)}`);

export const PM9_MAX = 999999;
export const PM9 = { name: "電力量計 PM-9", host: "192.0.2.39" } as const;
export const UPS1 = { name: "UPS-1", host: "192.0.2.40" } as const;

// ---------------------------------------------------------------- 予想

export interface CounterVariant {
  id: string;
  holdout?: boolean;
  prev: number;
  cur: number;
}

export const COUNTER_VARIANTS: readonly CounterVariant[] = [
  { id: "4-8-a", prev: 999990, cur: 15 },
  { id: "4-8-b", prev: 999985, cur: 6 },
  { id: "4-8-h", holdout: true, prev: 999970, cur: 12 },
];

export const PREDICT_TAIL = "数える範囲は、PM-9 の資料（レジスタ表など）に書かれています。";

export function counterVars(v: CounterVariant): Record<string, string> {
  const right = wrapDelta(v.prev, v.cur, PM9_MAX);
  const toTop = PM9_MAX - v.prev;
  return {
    prev: String(v.prev),
    cur: String(v.cur),
    right: String(right),
    w1: String(wrapDeltaOffByOne(v.prev, v.cur, PM9_MAX)),
    w2: String(v.cur),
    answer: `${right} kWh です。${v.prev} から ${PM9_MAX} までに ${toTop} kWh、${PM9_MAX} の次の 0 までに 1 kWh、0 から ${v.cur} までに ${v.cur} kWh で、合わせて ${right} kWh です。差 ${v.cur} − ${v.prev} = ${fmt(rawDelta(v.prev, v.cur))} に ${PM9_MAX + 1} を足しても同じです。${PREDICT_TAIL}`,
  };
}

export function predictFacts(v: CounterVariant): string[] {
  return [
    `読む点: ${PM9.name} の電力量（kWh）。1時間ごとに読む`,
    `PM-9 の資料: 0〜${PM9_MAX} kWh を数え、${PM9_MAX} の次は 0 に戻る`,
    "この1時間、PM-9 は止まらずに動いていた",
    `読んだ値: 10:00 に ${v.prev}、11:00 に ${v.cur}`,
  ];
}

// ---------------------------------------------------------------- 触る

export type MeterKey = "pm9" | "ups";
export const METERS: readonly MeterKey[] = ["pm9", "ups"];
export const METER_LABEL: Record<MeterKey, string> = { pm9: "PM-9 の電力量", ups: "UPS-1 の受けたバイト数" };

export const PM9_START = 999930;
export const PM9_PER_HOUR = 26;
export const UPS_START = 4294600000;
export const UPS_PER_HOUR = 240000;
/** sysUpTime at the start (one day, as UPS-1 answered in 3-8) and per hour (hundredths). */
export const UPTIME_START = 8640000;
export const UPTIME_PER_HOUR = 360000;
/** A restart 10 minutes before the read: sysUpTime 60000 and the bytes of those 10 minutes. */
export const REBOOT_UPTIME = 60000;
export const REBOOT_VALUE = UPS_PER_HOUR / 6;

export type RowKind = "start" | "up" | "wrap" | "reboot";
export interface Row {
  time: string;
  value: number;
  uptime?: number;
  diff: number | null;
  kind: RowKind;
}

/** The time n hours after 09:00 (the clock goes round after 24 hours). */
const hh = (n: number) => `${String((9 + n) % 24).padStart(2, "0")}:00`;

export interface CounterSim {
  meter: MeterKey;
  pm9: Row[];
  ups: Row[];
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export type TaskKey = "pmwrap" | "upswrap" | "reboot";

/** The restart button is offered once UPS-1 has wrapped, and not twice in a row. */
export function canReboot(sim: Pick<CounterSim, "ups" | "tasks">): boolean {
  return sim.tasks.upswrap && sim.ups.at(-1)?.kind !== "reboot";
}

/**
 * Rows are capped so a long session stays small (the table shows the last few): the oldest
 * row is dropped, so a step is never ignored (a restart after many hours still counts).
 */
export const MAX_ROWS = 24;

function keep(rows: Row[], row: Row): void {
  rows.push(row);
  if (rows.length > MAX_ROWS) rows.shift();
}

export function counterSim(actions: readonly Record<string, unknown>[]): CounterSim {
  let meter: MeterKey = "pm9";
  const pm9: Row[] = [{ time: hh(0), value: PM9_START, diff: null, kind: "start" }];
  const ups: Row[] = [{ time: hh(0), value: UPS_START, uptime: UPTIME_START, diff: null, kind: "start" }];
  const tasks: Record<TaskKey, boolean> = { pmwrap: false, upswrap: false, reboot: false };
  let pmHours = 0;
  let upsHours = 0;
  for (const a of actions) {
    if (a.action === "meter" && (a.to === "pm9" || a.to === "ups")) meter = a.to;
    else if (a.action === "hour" && a.meter === "pm9") {
      const last = pm9.at(-1) as Row;
      const value = advance(last.value, PM9_PER_HOUR, PM9_MAX);
      const kind: RowKind = value < last.value ? "wrap" : "up";
      pmHours += 1;
      keep(pm9, { time: hh(pmHours), value, diff: rawDelta(last.value, value), kind });
      if (kind === "wrap") tasks.pmwrap = true;
    } else if (a.action === "hour" && a.meter === "ups") {
      const last = ups.at(-1) as Row;
      const value = advance(last.value, UPS_PER_HOUR, COUNTER32_MAX);
      const kind: RowKind = value < last.value ? "wrap" : "up";
      upsHours += 1;
      keep(ups, {
        time: hh(upsHours),
        value,
        uptime: (last.uptime ?? 0) + UPTIME_PER_HOUR,
        diff: rawDelta(last.value, value),
        kind,
      });
      if (kind === "wrap") tasks.upswrap = true;
    } else if (a.action === "reboot" && canReboot({ ups, tasks })) {
      const last = ups.at(-1) as Row;
      upsHours += 1;
      keep(ups, {
        time: hh(upsHours),
        value: REBOOT_VALUE,
        uptime: REBOOT_UPTIME,
        diff: rawDelta(last.value, REBOOT_VALUE),
        kind: "reboot",
      });
      tasks.reboot = true;
    }
  }
  return { meter, pm9, ups, tasks, done: Object.values(tasks).every(Boolean) };
}

/** What the latest row of a meter says. */
export function rowNote(meter: MeterKey, rows: readonly Row[]): string {
  const cur = rows.at(-1);
  const prev = rows.at(-2);
  if (!cur || !prev || cur.diff === null) return "";
  if (meter === "pm9") {
    if (cur.kind === "wrap")
      return `${cur.time} の ${grouped(cur.value)} は前の回の ${grouped(prev.value)} より小さく、差は ${grouped(cur.diff)} です。PM-9 は ${grouped(PM9_MAX)} の次に 0 に戻るので、${grouped(PM9_MAX + 1)} を足した ${wrapDelta(prev.value, cur.value, PM9_MAX)} kWh が、この1時間に使った量です。`;
    return `${cur.time} の差は ${signedGrouped(cur.diff)} kWh です。この1時間に使った量です。`;
  }
  const up = { value: cur.value, uptime: cur.uptime ?? 0 };
  const before = { value: prev.value, uptime: prev.uptime ?? 0 };
  if (cur.kind === "reboot" && restarted(before, up))
    return `${cur.time} の ${grouped(cur.value)} は前の回の ${grouped(prev.value)} より小さく、差は ${grouped(cur.diff)} です。sysUpTime は ${grouped(before.uptime)} から ${grouped(up.uptime)} に戻りました。UPS-1 は ${up.uptime / 6000}分前に起動し直し、0 から数え直しています。起動し直す前に受けた分は分かりません。`;
  if (cur.kind === "wrap")
    return `${cur.time} の ${grouped(cur.value)} は前の回の ${grouped(prev.value)} より小さく、差は ${grouped(cur.diff)} です。sysUpTime は ${grouped(UPTIME_PER_HOUR)} 進んでいて、UPS-1 は止まっていません。Counter32 は ${grouped(COUNTER32_MAX)} の次に 0 に戻るので、${grouped(COUNTER32_MAX + 1)} を足した ${grouped(wrapDelta(prev.value, cur.value, COUNTER32_MAX))} バイトが、この1時間に受けた数です。`;
  return `${cur.time} の差は ${signedGrouped(cur.diff)} バイトです。sysUpTime も ${grouped(UPTIME_PER_HOUR)} 進みました。`;
}

export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  {
    key: "pmwrap",
    label: `PM-9 の値を ${grouped(PM9_MAX)} の先まで進める`,
    doneText: `差はマイナスでした。${grouped(PM9_MAX + 1)} を足すと、使った量になりました。`,
  },
  {
    key: "upswrap",
    label: `UPS-1 の数を ${grouped(COUNTER32_MAX)} の先まで進める`,
    doneText: "差はマイナスで、sysUpTime は進んでいました。",
  },
  {
    key: "reboot",
    label: "UPS-1 の再起動をはさむ",
    doneText: "差はマイナスで、sysUpTime は戻っていました。",
  },
];

export const COUNTER_WORDS: readonly [string, string][] = [
  [
    "Counter32",
    `SNMP の数の型の1つです。0〜${COUNTER32_MAX} を数え、${COUNTER32_MAX} の次は 0 に戻ります。数え始めの値は決まっていません。`,
  ],
  [
    "sysUpTime",
    `SNMP の機器で、SNMP に答える部分（エージェント）が起動してからの時間です。時刻ではありません。1/100 秒で数えるので、10分で ${uptimeTicks(10)}、1時間で ${uptimeTicks(60)} 増えます。起動し直すと、0 から数え直します。`,
  ],
  [
    "UPS-1",
    "UPS-1 の通信の口（LAN）が受けたデータの量（バイト数）を、Counter32 で数えます。数え始めの値は機器ごとに違いますが、UPS-1 は起動すると 0 から数え始めます（この場面では、数を小さくしてあります）。",
  ],
  [
    "PM-9",
    `電力量（kWh）を数えます。資料では 0〜${PM9_MAX} kWh で、${PM9_MAX} の次は 0 に戻ります（4-7 とは別の日で、1時間に ${PM9_PER_HOUR} kWh 使います）。`,
  ],
  [
    "facility-point-gateway",
    "読んだ値（× scale + offset）をそのまま送り、前の回との差は出しません。gateway.yaml の health.device_clock_check_s を書くと、SNMP の機器の sysUpTime.0 を読みます。前の回より小さければ、再起動としてログに残します（sysUpTime 自身が一周したときは除きます）。送る値は直しません。",
  ],
];

export const COUNTER_DONE = "一周した回も、起動し直した回も、差はマイナスでした。";

// ---------------------------------------------------------------- figures

export const CHECK_FACTS: readonly string[] = [
  "読む点: UPS-1 の受けたバイト数（Counter32）と sysUpTime",
  "読む間隔: 5分ごと（2つを同じ回に読む）",
  "出したいもの: 5分ごとに増えた数のグラフ",
];

export function counterSheetStage(v: CounterVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 読む点", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の点", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

/** One table line of a row, as the screen shows it. */
export function rowLine(meter: MeterKey, r: Row): string {
  const diff = r.diff === null ? "—" : signedGrouped(r.diff);
  return meter === "pm9"
    ? `${r.time} 値 ${grouped(r.value)}・差 ${diff}`
    : `${r.time} 値 ${grouped(r.value)}・差 ${diff}・sysUpTime ${grouped(r.uptime ?? 0)}`;
}

export function counterSheetTouch(): string {
  const pm = counterSim([1, 2, 3].map(() => ({ action: "hour", meter: "pm9" })));
  const ups = counterSim([
    { action: "hour", meter: "ups" },
    { action: "hour", meter: "ups" },
    { action: "reboot" },
  ]);
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...COUNTER_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: 見る値を2つから選ぶ。${PM9.name}（${PM9.host}）の電力量（kWh）は 09:00 に ${PM9_START}。${UPS1.name}（${UPS1.host}）の受けたバイト数（Counter32）は 09:00 に ${UPS_START}、sysUpTime は ${UPTIME_START}。表に、時刻・読んだ値・前の回との差（UPS-1 は sysUpTime も）が出る。`,
    "",
    `操作: 見る値のボタン（${METERS.map((m) => METER_LABEL[m]).join("・")}）、「1時間進める」、UPS-1 だけ「再起動をはさんで1時間進める」（UPS-1 を一周させたあとで押せる）。PM-9 は1時間に ${PM9_PER_HOUR} kWh、UPS-1 は1時間に ${UPS_PER_HOUR} バイト増える。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...pm.pm9
      .slice(1)
      .map((r, i) => `- PM-9 ${rowLine("pm9", r)}「${rowNote("pm9", pm.pm9.slice(0, i + 2))}」`),
    ...ups.ups
      .slice(1)
      .map((r, i) => `- UPS-1 ${rowLine("ups", r)}「${rowNote("ups", ups.ups.slice(0, i + 2))}」`),
    ...TASKS.map((t) => `- ${t.label}: 「${t.doneText}」`),
    `- 全部終えると: 「${COUNTER_DONE}」`,
  ].join("\n");
}
