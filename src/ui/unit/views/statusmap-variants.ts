import {
  type BacnetBit,
  bacnetQuality,
  bacnetValue,
  type MappedQuality,
  type UaClass,
  uaQuality,
  uaValue,
} from "../../../engine";

/**
 * Unit 5-8 「機器が知らせる状態と quality」: AHU-1's return air temperature (BACnet 1201,
 * analog-input 3) carries four state bits; R-1's chilled water outlet temperature (OPC UA, as in
 * 5-1) carries a StatusCode. Set the bits or the StatusCode and see the item facility-point-gateway
 * sends; the table of state → quality fills as each one is seen. Every quality and value comes
 * from src/engine/statusmap.ts (mapping.py `_quality_for`).
 *
 * The fourth bit (OUT_OF_SERVICE) is explained but not switched here: the 確認 applies the idea
 * to it (L-117).
 */

export const AHU_VALUE = 24.3;
export const UA_VALUE = 7.4;

/** The three bits the 触る switches. */
export const TOUCH_BITS = ["in_alarm", "fault", "overridden"] as const satisfies readonly BacnetBit[];
export type TouchBit = (typeof TOUCH_BITS)[number];

export const BIT_NAME: Readonly<Record<BacnetBit, string>> = {
  in_alarm: "IN_ALARM",
  fault: "FAULT",
  overridden: "OVERRIDDEN",
  out_of_service: "OUT_OF_SERVICE",
};

export const BIT_MEANING: Readonly<Record<BacnetBit, string>> = {
  in_alarm: "値が、機器に設定された警報の条件に入っている",
  fault: "センサーや配線の故障などで、値を信用できないと機器が判断している",
  overridden: "現場の手元の操作などで、値や出力が上書きされている",
  out_of_service:
    "保守などでオブジェクトが Out_Of_Service（切り離し）にされ、値が機器の測ったものから切り離されている（人が入れた値や、切り離したときの値のまま）",
};

export type Device = "bac" | "ua";
export const DEVICE_LABEL: Readonly<Record<Device, string>> = {
  bac: "AHU-1（BACnet）",
  ua: "R-1（OPC UA）",
};

export const UA_LABEL: Readonly<Record<UaClass, string>> = {
  good: "Good",
  uncertain: "Uncertain",
  bad: "Bad",
};

/** Rows of the state → quality table. `seed` rows are filled from the start. */
export const ROWS = [
  { id: "none", label: "AHU-1 印なし", seed: true },
  { id: "in_alarm", label: "AHU-1 IN_ALARM", seed: false },
  { id: "fault", label: "AHU-1 FAULT", seed: false },
  { id: "overridden", label: "AHU-1 OVERRIDDEN", seed: false },
  { id: "fault_plus", label: "AHU-1 FAULT とほかの印", seed: false },
  { id: "ua_good", label: "R-1 Good", seed: true },
  { id: "ua_uncertain", label: "R-1 Uncertain", seed: false },
  { id: "ua_bad", label: "R-1 Bad", seed: false },
] as const;
export type RowId = (typeof ROWS)[number]["id"];
export const TASK_ROWS = ROWS.filter((r) => !r.seed);

export interface StatusTouch {
  device: Device;
  bits: TouchBit[];
  ua: UaClass;
  seen: RowId[];
  all: boolean;
}

/** The table row the current state fills, if any. */
export function rowOf(device: Device, bits: readonly TouchBit[], ua: UaClass): RowId | null {
  if (device === "ua") return ua === "good" ? "ua_good" : ua === "uncertain" ? "ua_uncertain" : "ua_bad";
  if (bits.length === 0) return "none";
  if (bits.length === 1) return bits[0] as TouchBit;
  return bits.includes("fault") ? "fault_plus" : null;
}

export function statusTouch(actions: readonly Record<string, unknown>[]): StatusTouch {
  let device: Device = "bac";
  let bits: TouchBit[] = [];
  let ua: UaClass = "good";
  const seen: RowId[] = [];
  for (const a of actions) {
    if (a.action === "device" && (a.device === "bac" || a.device === "ua")) device = a.device;
    else if (
      a.action === "bit" &&
      (TOUCH_BITS as readonly unknown[]).includes(a.bit) &&
      typeof a.on === "boolean"
    ) {
      const b = a.bit as TouchBit;
      bits = a.on
        ? bits.includes(b)
          ? bits
          : TOUCH_BITS.filter((x) => x === b || bits.includes(x))
        : bits.filter((x) => x !== b);
      device = "bac";
    } else if (a.action === "ua" && (a.cls === "good" || a.cls === "uncertain" || a.cls === "bad")) {
      ua = a.cls;
      device = "ua";
    } else continue;
    const r = rowOf(device, bits, ua);
    if (r && !seen.includes(r) && TASK_ROWS.some((t) => t.id === r)) seen.push(r);
  }
  return { device, bits, ua, seen, all: seen.length === TASK_ROWS.length };
}

/** The item sent now: value and quality (engine). */
export function sentNow(
  device: Device,
  bits: readonly TouchBit[],
  ua: UaClass,
): { value: number | null; quality: MappedQuality } {
  if (device === "ua") return { value: uaValue(UA_VALUE, ua), quality: uaQuality(ua) };
  return { value: bacnetValue(AHU_VALUE), quality: bacnetQuality(bits) };
}

/** The quality shown in the table for a row (engine). */
export function rowQuality(id: RowId): MappedQuality {
  switch (id) {
    case "none":
      return bacnetQuality([]);
    case "in_alarm":
    case "fault":
    case "overridden":
      return bacnetQuality([id]);
    case "fault_plus":
      return bacnetQuality(["fault", "in_alarm"]);
    case "ua_good":
      return uaQuality("good");
    case "ua_uncertain":
      return uaQuality("uncertain");
    case "ua_bad":
      return uaQuality("bad");
  }
}

const v = (x: number | null, digits = 1) => (x === null ? "null" : x.toFixed(digits));

/** The sentence under the item for the current state (engine values only). */
export function statusNote(device: Device, bits: readonly TouchBit[], ua: UaClass): string {
  const out = sentNow(device, bits, ua);
  if (device === "ua") {
    if (ua === "good")
      return `StatusCode は Good です。value ${v(out.value)}、quality ${out.quality} で送ります。`;
    if (ua === "uncertain")
      return `Uncertain です。value ${v(out.value)} と一緒に、quality ${out.quality} で送ります。`;
    return `Bad です。OPC UA では、Bad の回の値は使わない決まりなので、ゲートウェイは value を ${v(out.value)} にして送ります。quality は ${out.quality} です。BACnet の FAULT の回は、値そのものは返ってくるので、読んだ値が入ります。`;
  }
  if (bits.length === 0)
    return `印は立っていません。value ${v(out.value)}、quality ${out.quality} で送ります。`;
  if (bits.length === 1) {
    const b = bits[0] as TouchBit;
    if (b === "fault")
      return `FAULT が立ちました。quality は ${out.quality} です。value には、読んだ ${v(out.value)} がそのまま入ります。`;
    if (b === "in_alarm")
      return `IN_ALARM が立ちました。BACnet では、警報の状態にあるという印で、値を信用できないという意味ではありません。この製品は、警報中の値を見分けられるよう quality を ${out.quality} に下げて送ります。value は ${v(out.value)} のままです。`;
    return `OVERRIDDEN が立ちました。値が測ったとおりとは限らないので、quality は ${out.quality} です。value は ${v(out.value)} のままです。`;
  }
  if (bits.includes("fault"))
    return `FAULT とほかの印が一緒に立つと、FAULT の ${out.quality} が先に決まります。value は ${v(out.value)} のままです。`;
  return `IN_ALARM と OVERRIDDEN は、どちらも ${out.quality} に直す印です。重なっても ${out.quality} で送ります。`;
}

/** 「ことば」 of 触る. */
export const STATUS_WORDS: readonly [string, string][] = [
  [
    "BACnet の4つの印",
    "BACnet のオブジェクトは、値（Present_Value）のほかに、4つのビットで自分の状態を知らせます。ビットが 1 なら、その印が立っています。",
  ],
  ...(["in_alarm", "fault", "overridden", "out_of_service"] as const).map(
    (b) => [BIT_NAME[b], `${BIT_MEANING[b]}印です。`] as [string, string],
  ),
  [
    "OPC UA の StatusCode",
    "OPC UA の値には、StatusCode が付いてきます。StatusCode は Good（使ってよい）・Uncertain（目的によっては合わないかもしれない）・Bad（使えない）の3つに分かれます（5-1）。",
  ],
  [
    "facility-point-gateway",
    "既定の設定では、BACnet の点を読むたびに4つのビットも読みます。印や StatusCode を、送る1件の quality（good・uncertain・bad。返事が来なければ comm_error）に直して送ります。",
  ],
];

export const STATUS_PREMISE = `ゲートウェイが、AHU-1 の還気温度（いまは ${AHU_VALUE.toFixed(1)}℃）と、R-1 の冷水出口温度（いまは ${UA_VALUE.toFixed(1)}℃）を読んでいます。上のボタンで、AHU-1 のビットと R-1 の StatusCode を変えると、送る1件と、下の表が変わります。OUT_OF_SERVICE のビットは、この画面では 0 のままです。`;

export const STATUS_DONE = `表の${TASK_ROWS.length}行を埋めました。機器が知らせる状態ごとに、送る quality が決まりました。`;

export const STATUS_PRODUCT =
  "facility-point-gateway は、BACnet の点を読むたびに Status_Flags も読み（bacnet.read_status_flags、既定で有効。1点ずつ読む機器では要求の数が倍になる）、FAULT を bad、OVERRIDDEN・IN_ALARM を uncertain にします。IN_ALARM を uncertain にするのは、警報中の値を見分けるための、この製品の方針です。Out_Of_Service の点も uncertain です。OPC UA には Bad_OutOfService があり、製品によっては bad にします。この製品は、値そのものは読めているので uncertain にします。OPC UA は StatusCode が Good・Uncertain・Bad のどれかを、そのまま quality に使います。Bad の回の値は使わない決まりなので、ゲートウェイは value を null にして送り、BACnet の FAULT の回は値そのものが返ってくるので読んだ値を入れます。bacnet.read_override_state を有効にすると、手動の指令が残っている点や Out_Of_Service のままの点を、状態の画面とダッシュボードに一覧で出します。";

// ---------------------------------------------------------------- 予想

export interface StatusVariant {
  id: string;
  holdout?: boolean;
  point: string;
  object: string;
  bit: Exclude<TouchBit, "in_alarm">;
}

export const STATUS_VARIANTS: readonly StatusVariant[] = [
  { id: "5-8-a", point: "還気温度", object: "analog-input 3", bit: "fault" },
  { id: "5-8-b", point: "還気温度", object: "analog-input 3", bit: "overridden" },
  { id: "5-8-h", holdout: true, point: "給気温度", object: "analog-input 4", bit: "fault" },
];

export function statusVars(sv: StatusVariant): Record<string, string> {
  const right = bacnetQuality([sv.bit]);
  const name = BIT_NAME[sv.bit];
  if (sv.bit === "fault")
    return {
      point: sv.point,
      flag: name,
      right,
      w1: "comm_error",
      w2: bacnetQuality(["overridden"]),
      answer: `${right} です。${name} は、機器が値を信用できないと知らせる印です。値は読めているので comm_error ではなく、ゲートウェイは quality を ${right} にして送ります。次の画面で、ほかの印も立てて見ましょう。`,
    };
  return {
    point: sv.point,
    flag: name,
    right,
    w1: bacnetQuality([]),
    w2: bacnetQuality(["fault"]),
    answer: `${right} です。${name} は、値や出力が手元の操作などで上書きされている印です。値は読めていても、測ったとおりとは限らないので、ゲートウェイは quality を ${right} にして送ります。次の画面で、ほかの印も立てて見ましょう。`,
  };
}

export function predictLines(sv: StatusVariant): string[] {
  return [
    `AHU-1（BACnet の機器 1201）の${sv.point}（${sv.object}）を、ゲートウェイが読む。設定は既定のまま`,
    "ゲートウェイは、値と一緒に機器が付けている状態の印も読み、印の意味に合う quality にして送る",
    "quality: good＝使ってよい／uncertain＝使えるが、目的によっては合わないかもしれない／bad＝使えない／comm_error＝返事が来ず読めなかった",
    `立った印: ${BIT_NAME[sv.bit]}（${BIT_MEANING[sv.bit]}）。値は ${AHU_VALUE.toFixed(1)}℃ と読めた`,
  ];
}

// ---------------------------------------------------------------- 確認

export const CHECK_HAND_VALUE = 24.0;

export const CHECK_LINES: readonly string[] = [
  `AHU-1 の還気温度: センサー交換の1時間、Out_Of_Service にして ${CHECK_HAND_VALUE.toFixed(1)} を手で入れた`,
  "points.csv: valid_min 0・valid_max 50　／　ゲートウェイの設定: 既定のまま",
  "R-1（OPC UA）の冷水出口温度も、同じゲートウェイが読んでいる",
];

// ---------------------------------------------------------------- sheet

export function statusSheetStage(sv: StatusVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(sv) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

const stateOf = (id: RowId): { device: Device; bits: TouchBit[]; ua: UaClass } => {
  if (id === "ua_good") return { device: "ua", bits: [], ua: "good" };
  if (id === "ua_uncertain") return { device: "ua", bits: [], ua: "uncertain" };
  if (id === "ua_bad") return { device: "ua", bits: [], ua: "bad" };
  if (id === "none") return { device: "bac", bits: [], ua: "good" };
  if (id === "fault_plus") return { device: "bac", bits: ["in_alarm", "fault"], ua: "good" };
  return { device: "bac", bits: [id], ua: "good" };
};

export function statusSheetTouch(): string {
  const line = (id: RowId) => {
    const st = stateOf(id);
    const out = sentNow(st.device, st.bits, st.ua);
    return `送る1件 value ${v(out.value)}　quality ${out.quality}。下に「${statusNote(st.device, st.bits, st.ua)}」`;
  };
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...STATUS_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${STATUS_PREMISE}`,
    "",
    `ボタン: 機器 ${(["bac", "ua"] as const).map((d) => `「${DEVICE_LABEL[d]}」`).join("・")}。AHU-1 のビット ${TOUCH_BITS.map((b) => `「${BIT_NAME[b]}」`).join("・")}（押すたびに 1・0 が切り替わる）。R-1 の StatusCode 「Good」・「Uncertain」・「Bad」。`,
    "",
    `はじめの表示: ${line("none")}`,
    `表（状態 → 送る quality）: ${ROWS.map((r) => `${r.label} → ${r.seed ? rowQuality(r.id) : "？"}`).join(" / ")}`,
    "",
    `ためすこと: 表の「？」の${TASK_ROWS.length}行を、ボタンで同じ状態にして埋める`,
    "",
    "ためしたあとに出る表示と文（その状態にするまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASK_ROWS.map((r) => `- ${r.label}: 表に「${rowQuality(r.id)}」。${line(r.id)}`),
    `- ${TASK_ROWS.length}行を埋めると: 「${STATUS_DONE}」`,
  ].join("\n");
}
