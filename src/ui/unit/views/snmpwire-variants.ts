import {
  countWordVisible,
  type PduKind,
  type SnmpVersion,
  type WirePacket,
  type WireView,
  wireView,
} from "../../../engine";

/**
 * Unit 8-6 「SNMP の合言葉の守り方」: what someone copying packets on the way reads of SNMP. UPS-1
 * (192.0.2.40, v2c, as 1-7・3-8・4-8) and UPS-2 (192.0.2.41, as 1-2) are read by GW-1; UPS-1 also
 * sends Traps to a monitoring server (this scene only). Counts come from src/engine/snmpwire.ts.
 * The word's name is the 用語 answer, so no text here says it (8-4・8-5 call it 「SNMP の合言葉」).
 * facility-point-gateway reads SNMP v2c and v3 (authPriv only; keys from environment variables).
 */

export const UPS1 = "UPS-1（192.0.2.40）";
export const UPS2 = "UPS-2（192.0.2.41）";
export const BATTERY_OID = "1.3.6.1.2.1.33.1.2.7.0";
export const BATTERY_VALUE = 24;
export const V3_USER = "gw-reader";
export const CHANGED_WORD = "Rk7-mq2Lz";

// ---------------------------------------------------------------- 予想

export interface WireGroup {
  from: string;
  to: string;
  kind: PduKind;
  version: SnmpVersion;
  count: number;
}

export interface SnmpWireVariant {
  id: string;
  holdout?: boolean;
  groups: readonly WireGroup[];
}

const g = (from: string, to: string, kind: PduKind, version: SnmpVersion, count: number): WireGroup => ({
  from,
  to,
  kind,
  version,
  count,
});

export const SNMP_WIRE_VARIANTS: readonly SnmpWireVariant[] = [
  {
    id: "8-6-a",
    groups: [
      g("GW-1", "UPS-1", "get", "v2c", 2),
      g("UPS-1", "GW-1", "response", "v2c", 2),
      g("UPS-1", "監視サーバー", "trap", "v2c", 1),
      g("GW-1", "UPS-2", "get", "v3", 1),
      g("UPS-2", "GW-1", "response", "v3", 1),
    ],
  },
  {
    id: "8-6-b",
    groups: [
      g("GW-1", "UPS-1", "get", "v2c", 3),
      g("UPS-1", "GW-1", "response", "v2c", 3),
      g("UPS-1", "監視サーバー", "trap", "v2c", 2),
      g("GW-1", "UPS-2", "get", "v3", 1),
      g("UPS-2", "GW-1", "response", "v3", 1),
    ],
  },
  {
    id: "8-6-h",
    holdout: true,
    groups: [
      g("GW-1", "UPS-1", "get", "v2c", 2),
      g("UPS-1", "GW-1", "response", "v2c", 2),
      g("UPS-1", "監視サーバー", "trap", "v2c", 2),
      g("GW-1", "UPS-2", "get", "v3", 1),
      g("UPS-2", "GW-1", "response", "v3", 1),
    ],
  },
];

export function packetsOf(v: SnmpWireVariant): WirePacket[] {
  return v.groups.flatMap((x) =>
    Array.from({ length: x.count }, () => ({ version: x.version, kind: x.kind })),
  );
}

export function predictCounts(v: SnmpWireVariant) {
  const p = packetsOf(v);
  return {
    right: countWordVisible(p, "all"),
    requests: countWordVisible(p, "requests"),
    noTrap: countWordVisible(p, "noTrap"),
    every: countWordVisible(p, "every"),
  };
}

const KIND_LABEL: Readonly<Record<PduKind, string>> = {
  get: "GetRequest（要求）",
  response: "Response（返事）",
  trap: "Trap（通知）",
};

const sum = (v: SnmpWireVariant, f: (x: WireGroup) => boolean) =>
  v.groups.filter(f).reduce((n, x) => n + x.count, 0);

export function snmpWireVars(v: SnmpWireVariant): Record<string, string> {
  const n = predictCounts(v);
  const gets = sum(v, (x) => x.version === "v2c" && x.kind === "get");
  const resps = sum(v, (x) => x.version === "v2c" && x.kind === "response");
  const traps = sum(v, (x) => x.version === "v2c" && x.kind === "trap");
  const v3 = sum(v, (x) => x.version === "v3");
  return {
    right: String(n.right),
    w1: String(n.requests),
    w2: String(n.noTrap),
    w3: String(n.every),
    answer: `${n.right}つです。v2c の要求${gets}つ・返事${resps}つ・Trap ${traps}つは、どれも版・合言葉・PDU の形のメッセージで、合言葉が暗号にされずに載っています。UPS-1 が返す返事にも、自分から送る Trap（Trap 用に設定した合言葉）にも、合言葉が入ります。UPS-2 とやりとりした v3 の${v3}つには、合言葉の欄がありません。次の画面で、写したパケットの中身を見ましょう。`,
  };
}

/** The message shapes as the figure states them (the deciding rule, L-165・L-359). */
export const SHAPE_V2C = "v2c のメッセージの形: 版・合言葉・PDU（暗号にしない）";
export const V3_PREMISE = "v3 の GW-1 は、前の読み取りで、UPS-2 と確かめに要るやりとりを済ませている";
export const SHAPE_V3 =
  "v3（authPriv）のメッセージの形: 版・利用者の名前など・暗号にした PDU（合言葉の欄はない）";

export function predictLines(v: SnmpWireVariant): string[] {
  return [
    "途中のネットで写したパケット（SNMP、UDP）:",
    ...v.groups.map((x) => `${x.from} → ${x.to}: ${KIND_LABEL[x.kind]}・${x.version} ×${x.count}`),
    SHAPE_V2C,
    SHAPE_V3,
    V3_PREMISE,
    "数える物: 合言葉がそのまま読めるパケットの数",
  ];
}

// ---------------------------------------------------------------- 触る

export const WORD_CHOICES = ["public", "changed"] as const;
export type WordChoice = (typeof WORD_CHOICES)[number];

export const TASKS = [
  { id: "v2c-public", version: "v2c", word: "public", title: "v2c・合言葉 public のまま、Get を写す" },
  { id: "v2c-changed", version: "v2c", word: "changed", title: "v2c・合言葉を変えて、Get を写す" },
  { id: "v3", version: "v3", word: null, title: "v3（authPriv）にして、Get を写す" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface Copied {
  version: SnmpVersion;
  word: WordChoice;
}

export interface SnmpWireTouch {
  version: SnmpVersion;
  word: WordChoice;
  last: Copied | null;
  done: TaskId[];
  all: boolean;
}

export function snmpWireTouch(actions: readonly Record<string, unknown>[]): SnmpWireTouch {
  let version: SnmpVersion = "v2c";
  let word: WordChoice = "public";
  let last: Copied | null = null;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "version" && (a.version === "v2c" || a.version === "v3")) version = a.version;
    else if (a.action === "word" && (a.word === "public" || a.word === "changed")) word = a.word;
    else if (a.action === "copy") {
      last = { version, word };
      const t = TASKS.find((x) => x.version === version && (x.word === null || x.word === word));
      if (t && !done.includes(t.id)) done.push(t.id);
    }
  }
  return { version, word, last, done, all: done.length === TASKS.length };
}

export const wordText = (w: WordChoice) => (w === "public" ? "public" : CHANGED_WORD);

/** The two copied packets of one Get, as someone on the way reads them (engine: wireView). */
export function copiedViews(c: Copied): [WireView, WireView] {
  const w = wordText(c.word);
  return [
    wireView(c.version, w, V3_USER, `GetRequest ${BATTERY_OID}`),
    wireView(c.version, w, V3_USER, `Response ${BATTERY_OID} = ${BATTERY_VALUE}`),
  ];
}

const viewText = (label: string, x: WireView) =>
  `${label}: 版 ${x.version}・${x.word !== null ? `合言葉 ${x.word}` : `利用者 ${x.user}`}・${x.pdu ?? "PDU は暗号（読めない）"}`;

export function copiedLines(c: Copied): string[] {
  const [req, res] = copiedViews(c);
  const lines = [viewText("GW-1 → UPS-1", req), viewText("UPS-1 → GW-1", res)];
  if (c.version === "v2c")
    lines.push(
      c.word === "public"
        ? `写した人に読めたもの: 合言葉 public と、電池温度 ${BATTERY_VALUE} ℃`
        : `写した人に読めたもの: 変えた合言葉 ${CHANGED_WORD} と、電池温度 ${BATTERY_VALUE} ℃`,
    );
  else
    lines.push(
      "写した人に読めたもの: 版・利用者の名前と、確かめに使う暗号でない欄。鍵はパケットに載らず、何を読んだか・値は暗号で読めない",
    );
  return lines;
}

/** 「ことば」 of 触る. */
export const SNMP_WIRE_WORDS: readonly [string, string][] = [
  [
    "SNMP の合言葉",
    "v2c で、GW-1 がメッセージに添える、暗号にしない共有の文字列です。UPS-1 は、合言葉が自分の設定と合えば答え、合わなければ答えずに捨てます（GW-1 からはタイムアウトに見えます）。",
  ],
  ["public", "多くの機器が、工場から出すときに入れている読み取りの合言葉です。"],
  [
    "v3（authPriv）",
    "合言葉の代わりに、利用者の名前と鍵で確かめ（auth）、PDU を暗号にする（priv）形です。鍵そのものはパケットに載りません。",
  ],
  ["PDU", "メッセージの中身です。何を読むか（OID）と、返ってきた値が入ります。"],
  ["写す", "途中のネットにつないだ機械で、流れるパケットの中身を記録することです。"],
];

export const SNMP_WIRE_PREMISE = `問いとは別の場面です。GW-1 が ${UPS1}の電池温度（${BATTERY_OID}）を1回 Get し、途中のネットで要求と返事を写します。上のボタンで版と合言葉を選び、「Get を写す」を押します。v3 のときの GW-1 の設定は、利用者 ${V3_USER} と、鍵を入れた環境変数の名前だけです（確かめと暗号の方式は、UPS-1 と合わせた製品の既定）。v3 のときは、確かめに要るやりとりは前の読み取りで済ませています。`;

export const SNMP_WIRE_DONE = `${TASKS.length}つをためしました。v2c では、合言葉を変えても、写した人に合言葉と値が読めました。v3（authPriv）では、版・利用者の名前と、確かめに使う暗号でない欄のほかは読めず、何を読んだか・値は読めませんでした。`;

export const SNMP_WIRE_PRODUCT =
  "製品の例: facility-point-gateway は、SNMP の v2c と v3 で読みます。v3 は、確かめと暗号の両方を使う authPriv だけに対応し（既定は SHA-256 と AES-128）、鍵は gateway.yaml に環境変数の名前（auth_key_env・priv_key_env）だけを書きます。鍵がないか8文字より短いと、確かめだけの形や、暗号なしの形に切り替えずに読み取りを失敗にします。v2c の community は、書かなければ public になるので、gateway.yaml に書くか、community_env で環境変数から渡します。gateway doctor は v2c の機器ごとに、community と値が平文で流れると注意を出します。snmp.forbid_v2c: true にすると、v2c の機器がある設定を読み込みません。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "GW-1 ─ Get（v2c）─ UPS-1（192.0.2.40）",
  "UPS-1: 工場出荷のまま。読み取りの合言葉 public、書き込みの合言葉 private",
  "同じネット: テナントの機器もつながっている",
  "UPS-1: 停電などを Trap で監視サーバーへ知らせる（同じネット）。Trap に添える合言葉は、読み取りの合言葉とは別の欄で、工場出荷のまま",
  "UPS-1 は v3（authPriv）にも対応している",
];

// ---------------------------------------------------------------- sheet

export function snmpWireSheetStage(v: SnmpWireVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function snmpWireSheetTouch(): string {
  const cases: Copied[] = [
    { version: "v2c", word: "public" },
    { version: "v2c", word: "changed" },
    { version: "v3", word: "public" },
  ];
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SNMP_WIRE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${SNMP_WIRE_PREMISE}`,
    "",
    `ボタン: 版「v2c」「v3（authPriv）」、合言葉「public」「${CHANGED_WORD} に変える」（v2c のとき）、「Get を写す」。押すと、下に写したパケットが出ます。`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "写したあとに出る文（その組で押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map(
      (c) =>
        `- ${c.version === "v2c" ? `v2c・合言葉 ${wordText(c.word)}` : "v3（authPriv）"}: ${copiedLines(c).join(" / ")}`,
    ),
    `- ${TASKS.length}つためすと: 「${SNMP_WIRE_DONE}」`,
  ].join("\n");
}
