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

/**
 * One row of the 予想 table: the policy and the mode, side by side. Plain names only, so each row
 * keeps 40px or more to spare at 320px; CI's fonts are wider than local ones (L-376).
 */
export const pairCells = (p: OfferedPair): [string, string] => [
  p.mode === "None" ? "None" : p.policy,
  p.mode,
];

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

/** The one line under the pairs (short enough for one line at 320px; 署名 is named in the None row). */
export const PREDICT_WORDS = "暗号: 鍵を持つ相手しか読めない形にすること";

/** The 予想 figure as text: the head, one line per pair, then the two words (for the sheet). */
export function predictLines(v: OpcVariant): string[] {
  return [...predictCounts(v).pairs.map((p) => pairCells(p).join(" ／ ")), PREDICT_WORDS];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_MODES = ["Sign", "SignAndEncrypt"] as const satisfies readonly SecMode[];
export type TouchMode = (typeof TOUCH_MODES)[number];

export const TASKS = [
  { id: "none", title: "方式 None で読む" },
  { id: "sign", title: "方式を None 以外にし、守り方 Sign で読む" },
  { id: "encrypt", title: "守り方 SignAndEncrypt で読む" },
  { id: "rogue", title: "SignAndEncrypt のまま、相手をなりすました機械にして読む" },
  { id: "noneRogue", title: "方式を None に戻し、相手はなりすました機械のまま読む" },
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
  if (r.policy === "None") return r.peer === "real" ? "none" : "noneRogue";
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

/** The line above the mode buttons while the policy is None (the buttons cannot be pressed then). */
export const MODE_NONE_NOTE = "守り方: None（方式が None のときは、守り方も None になり、選べません）";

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
    "サーバーが、自分がだれかを示すために出すものです。暗号に使う鍵の片方（公開鍵）が入っています。もう片方の秘密鍵はサーバーだけが持ち、外に出しません。証明書はだれでも写して示せますが、秘密鍵がない機械は、本物として通信を組めません。GW-1 は、示された証明書が信用する証明書の一覧にあるかを確かめてからつなぎます。",
  ],
];

export const OPC_PREMISE = `問いとは別の場面です。GW-1 が、OPC UA のサーバー（opc.tcp://192.0.2.30:4840）から、AHU-1 の還気温度（ns=2;s=AHU-1.RA-T、${TOUCH_VALUE} ℃）を読みます。GW-1 の信用する証明書の一覧には、このサーバーの証明書を入れてあります。途中のネットには、パケットを写す人がいます。「なりすました機械」は、サーバーのふりをして、自分の証明書を示す機械です。上のボタンで選び、「1回読む」を押します。`;

export const OPC_DONE = `${TASKS.length}つをためしました。Sign では、写した人にも値が読めましたが、途中の書き換えには GW-1 が気づきました。SignAndEncrypt では、値も読めませんでした。None では、どちらも守れませんでした。一覧にない証明書を示した機械には、GW-1 はつなぎませんでした。None では、なりすました機械にもつなぎ、返された値を受け取りました。`;

/** First on the card after the 用語 step: which 触る word is which OPC UA name (OPC 10000-4 §7.14). */
export const OPC_TERM_MAP =
  "触るの「暗号の方式」がセキュリティポリシー、「守り方」がセキュリティモードです。セキュリティレベルは、サーバーがつなぎ方ごとに示す、守りの強さの目安の数です（大きいほど強い）。";

export const OPC_PRODUCT =
  "製品の例: facility-point-gateway の gateway.yaml では、OPC UA のサーバーごとに security_policy（触るの「暗号の方式」。none・basic256sha256・aes128_sha256_rsaoaep・aes256_sha256_rsapss）と security_mode（触るの「守り方」。sign・sign_and_encrypt）を書きます。security_policy の既定は none で、触るの None と同じく、途中で写した人に値が読めます。none のときは security_mode は使われません。none 以外にするときは、GW-1 も自分の証明書と秘密鍵のファイルを持ちます。server_certificate にサーバーの証明書のファイルを1つ書くと、この製品はその証明書だけを信用します。書かないと、この製品は、つなぐときにサーバーが示した証明書を受け入れます。確認で誤りとした、照らさずに受け入れる設定と同じ構えなので、server_certificate を書いて使います（ADR 0008 は trust-on-first-use と呼び、なりすましがありうるネットでは弱い構えとしています）。証明書が作り直されたら、管理者から別の道で受け取り、指紋を確かめてから、ファイルを差し替えて再起動します。ユーザー名でつなぐときのパスワードは、password_env に環境変数の名前だけを書きます。";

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
    `ボタン: 暗号の方式「${SEC_POLICIES.join("」「")}」、守り方「${TOUCH_MODES.join("」「")}」、相手「${PEER_LABEL.real}」「${PEER_LABEL.rogue}」、「1回読む」。はじめは None・本物のサーバー。方式が None の間は守り方のボタンが押せず、ボタンの上に「${MODE_NONE_NOTE}」と出ます（None 以外にすると、守り方ははじめ SignAndEncrypt）。読むと、下に結果が出ます。ためすことの外の組でも読めます。`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "読んだあとに出る文（その組で読むまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map((c) => `- ${name(c)}: ${readLines(c).join(" / ")}`),
    "- ほかの組（Basic256Sha256・SignAndEncrypt、Sign・なりすました機械など）も、同じ形の文が出ます。",
    `- ${TASKS.length}つためすと: 「${OPC_DONE}」`,
  ].join("\n");
}
