import {
  alterationNoticed,
  connectTo,
  countMode,
  countReadable,
  effectiveMode,
  type OfferedPair,
  OPC_OFFERED,
  type Peer,
  peerInList,
  readableOnWire,
  SEC_POLICIES,
  type SecMode,
  type SecPolicy,
} from "../../../engine";

/**
 * Unit 8-8 「OPC UA の証明書」: an OPC UA server offers pairs of (policy ／ mode); someone copying
 * packets on the way reads the value unless the mode is SignAndEncrypt, and an altered value is
 * noticed unless the mode is None (OPC 10000-2 §4.8). The client opens the session only with a
 * server whose certificate is in its trust list (§4.10・§5.1.10). Counts and outcomes come from
 * src/engine/opcsec.ts. The term word, and the product's setting key that spells it, stay off
 * this screen until the 用語 step (L-257・L-290).
 */

export const TOUCH_VALUE = 23.5;
export const ALTERED_VALUE = 30.0;

// ---------------------------------------------------------------- 予想

export interface OpcVariant {
  id: string;
  holdout?: boolean;
  /** Key of the offered pairs in OPC_OFFERED. */
  offered: "a" | "b" | "h";
}

export const OPC_VARIANTS: readonly OpcVariant[] = [
  { id: "8-8-a", offered: "a" },
  { id: "8-8-b", offered: "b" },
  { id: "8-8-h", holdout: true, offered: "h" },
];

const pairLabel = (p: OfferedPair) =>
  p.mode === "None" ? "None ／ None（署名も暗号もしない）" : `${p.policy} ／ ${p.mode}`;

export function predictCounts(v: OpcVariant) {
  const pairs = OPC_OFFERED[v.offered] ?? [];
  return {
    pairs,
    right: countReadable(pairs),
    noneOnly: countMode(pairs, "None"),
    all: pairs.length,
    encrypted: countMode(pairs, "SignAndEncrypt"),
  };
}

export function opcVars(v: OpcVariant): Record<string, string> {
  const n = predictCounts(v);
  const read = n.pairs.filter((p) => readableOnWire(p.mode)).map(pairLabel);
  return {
    right: String(n.right),
    w1: String(n.noneOnly),
    w2: String(n.all),
    answer: `${n.right}つです。値が読めるのは、中身を暗号にしない組で、${read.join("・")} です。SignAndEncrypt の組（${n.encrypted}つ）は中身が暗号になり、写しても読めないので数えません。Sign は署名を付けるだけで、中身はそのままです。次の画面で、守り方を切り替えて読み、写した人に何が見えるかを確かめましょう。`,
  };
}

export const PREDICT_HEAD = "OPC UA のサーバーが示した、つなぎ方の組（暗号の方式 ／ 守り方）:";
export const PREDICT_WORDS =
  "署名: 書き換えられたら、受け取った側が分かる印。暗号: 鍵を持つ相手にしか読めない形にすること";
export const PREDICT_SCENE = "場面: GW-1 はどの組でもつなげる。途中のネットで、だれかがパケットを写している";

export function predictLines(v: OpcVariant): string[] {
  return [PREDICT_HEAD, ...predictCounts(v).pairs.map(pairLabel), PREDICT_WORDS, PREDICT_SCENE];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_MODES = ["Sign", "SignAndEncrypt"] as const satisfies readonly SecMode[];
export type TouchMode = (typeof TOUCH_MODES)[number];

export const TASKS = [
  { id: "none", title: "方式 None で読む" },
  { id: "sign", title: "方式を None 以外にし、守り方 Sign で読む" },
  { id: "encrypt", title: "守り方 SignAndEncrypt で読む" },
  { id: "rogue", title: "SignAndEncrypt のまま、相手をなりすました機械にして読む" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface Read {
  policy: SecPolicy;
  mode: TouchMode;
  peer: Peer;
}

export interface OpcTouch extends Read {
  last: Read | null;
  done: TaskId[];
  all: boolean;
}

function taskOf(r: Read): TaskId | null {
  if (r.policy === "None") return r.peer === "real" ? "none" : null;
  if (r.peer === "rogue") return r.mode === "SignAndEncrypt" ? "rogue" : null;
  return r.mode === "Sign" ? "sign" : "encrypt";
}

export function opcTouch(actions: readonly Record<string, unknown>[]): OpcTouch {
  let policy: SecPolicy = "None";
  let mode: TouchMode = "SignAndEncrypt";
  let peer: Peer = "real";
  let last: Read | null = null;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "policy" && (SEC_POLICIES as readonly unknown[]).includes(a.policy))
      policy = a.policy as SecPolicy;
    else if (a.action === "mode" && (TOUCH_MODES as readonly unknown[]).includes(a.mode))
      mode = a.mode as TouchMode;
    else if (a.action === "peer" && (a.peer === "real" || a.peer === "rogue")) peer = a.peer;
    else if (a.action === "read") {
      last = { policy, mode, peer };
      const t = taskOf(last);
      if (t && !done.includes(t)) done.push(t);
    }
  }
  return { policy, mode, peer, last, done, all: done.length === TASKS.length };
}

/** The lines shown after one read (engine: session, what is readable, what is noticed). */
export function readLines(r: Read): string[] {
  const eff = effectiveMode(r.policy, r.mode);
  const session = connectTo(r.policy, "list", peerInList(r.peer));
  if (session === "refused")
    return [
      "GW-1: なりすました機械が示した証明書は、信用する証明書の一覧にない。つながずに止めた",
      "GW-1 は値を受け取っていない",
    ];
  if (r.policy === "None") {
    const head = "GW-1: 方式 None なので、証明書を確かめずにつないだ";
    if (r.peer === "rogue")
      return [
        head,
        `GW-1 が受け取った値: ${ALTERED_VALUE.toFixed(1)}（なりすました機械が返した値。GW-1 には見分けられない）`,
      ];
    return [
      head,
      `写した人に見える値: ${TOUCH_VALUE}`,
      `途中で ${ALTERED_VALUE.toFixed(1)} に書き換えると: GW-1 は気づかず、${ALTERED_VALUE.toFixed(1)} を受け取る`,
    ];
  }
  return [
    `GW-1: サーバーの証明書は一覧にある。${r.policy}・${eff} でつないだ`,
    readableOnWire(eff)
      ? `写した人に見える値: ${TOUCH_VALUE}`
      : "写した人に見える値: なし（中身が暗号になっていて読めない）",
    alterationNoticed(eff)
      ? `途中で ${ALTERED_VALUE.toFixed(1)} に書き換えると: 署名が合わないので、GW-1 は受け取らない`
      : `途中で ${ALTERED_VALUE.toFixed(1)} に書き換えると: GW-1 は気づかず、受け取る`,
  ];
}

export const PEER_LABEL: Readonly<Record<Peer, string>> = {
  real: "本物のサーバー",
  rogue: "なりすました機械",
};

export const OPC_WORDS: readonly [string, string][] = [
  ["署名", "書き換えられたら受け取った側が分かる印を、送る中身に付けることです。"],
  ["暗号", "鍵を持つ相手にしか読めない形に、中身を変えることです。"],
  [
    "暗号の方式",
    "署名と暗号に使う計算のやり方の組の名前です（Basic256Sha256・Aes256_Sha256_RsaPss）。None は、どちらも使いません。",
  ],
  ["守り方", "Sign は署名だけ、SignAndEncrypt は署名と暗号です。方式が None のときは、守り方も None です。"],
  [
    "証明書",
    "サーバーが、自分がだれかを示すために出すものです。暗号に使う鍵の片方（公開鍵）が入っています。GW-1 は、信用する証明書の一覧にあるかを確かめてからつなぎます。",
  ],
];

export const OPC_PREMISE = `問いとは別の場面です。GW-1 が、OPC UA のサーバー（opc.tcp://192.0.2.30:4840）から、AHU-1 の還気温度（ns=2;s=AHU-1.RA-T、${TOUCH_VALUE} ℃）を読みます。GW-1 の信用する証明書の一覧には、このサーバーの証明書を入れてあります。途中のネットには、パケットを写す人がいます。「なりすました機械」は、サーバーのふりをして、自分の証明書を示す機械です。上のボタンで選び、「1回読む」を押します。`;

export const OPC_DONE = `${TASKS.length}つをためしました。Sign では、写した人にも値が読めましたが、途中の書き換えには GW-1 が気づきました。SignAndEncrypt では、値も読めませんでした。None では、どちらも守れませんでした。一覧にない証明書を示した機械には、GW-1 はつなぎませんでした。`;

export const OPC_PRODUCT =
  "製品の例: facility-point-gateway の gateway.yaml では、OPC UA のサーバーごとに security_policy（none・basic256sha256・aes128_sha256_rsaoaep・aes256_sha256_rsapss。既定は none）と security_mode（sign・sign_and_encrypt。既定は sign_and_encrypt）を書きます。none 以外にするときは、GW-1 自身の証明書と秘密鍵のファイルも要ります。server_certificate にサーバーの証明書のファイルを書くと、その証明書だけを信用します。書かないと、つないだときにサーバーが示した証明書を受け入れます（ADR 0008 は trust-on-first-use と呼び、なりすましがありうるネットでは弱い構えとしています）。README は、サーバーの証明書を、守りたい通信とは別の道で管理者から受け取り、指紋を確かめてから置くよう勧めています。ユーザー名でつなぐときのパスワードは、password_env に環境変数の名前だけを書きます。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "GW-1 ─ R-1 の OPC UA のサーバー（4840 番）: Aes256_Sha256_RsaPss・SignAndEncrypt",
  "きのう: R-1 の保守で、R-1 の証明書を作り直した",
  "GW-1 の記録: サーバーの証明書が、信用する証明書の一覧にない（つながらない）",
];

export const TERM_LINES: readonly string[] = ["GW-1 ─ OPC UA のサーバー（4840 番）"];

// ---------------------------------------------------------------- sheet

export function opcSheetStage(v: OpcVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function opcSheetTouch(): string {
  const cases: Read[] = [
    { policy: "None", mode: "SignAndEncrypt", peer: "real" },
    { policy: "Basic256Sha256", mode: "Sign", peer: "real" },
    { policy: "Aes256_Sha256_RsaPss", mode: "SignAndEncrypt", peer: "real" },
    { policy: "Aes256_Sha256_RsaPss", mode: "SignAndEncrypt", peer: "rogue" },
    { policy: "None", mode: "SignAndEncrypt", peer: "rogue" },
  ];
  const name = (r: Read) => `${r.policy}${r.policy === "None" ? "" : `・${r.mode}`}・${PEER_LABEL[r.peer]}`;
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...OPC_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${OPC_PREMISE}`,
    "",
    `ボタン: 暗号の方式「${SEC_POLICIES.join("」「")}」、守り方「${TOUCH_MODES.join("」「")}」、相手「${PEER_LABEL.real}」「${PEER_LABEL.rogue}」、「1回読む」。はじめは None・SignAndEncrypt・本物のサーバー。読むと、下に結果が出ます。`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "読んだあとに出る文（その組で読むまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map((c) => `- ${name(c)}: ${readLines(c).join(" / ")}`),
    `- ${TASKS.length}つためすと: 「${OPC_DONE}」`,
  ].join("\n");
}
