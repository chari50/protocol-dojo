import {
  AUTH_RETRY_S,
  isoWithOffset,
  RETRY_AFTER_CAP_S,
  retryAfterWait,
  type SendOutcome,
  sendOutcome,
} from "../../../engine";

/**
 * Unit 6-1 「HTTPS で送る」: one item goes to the cloud's API over HTTPS. Four scenes show
 * what came back (200・401・429, or no reply because the certificate check stopped the
 * connection) and the learner picks what the gateway does with the item. What each reply
 * means comes from src/engine/send.ts, which mirrors facility-point-gateway's sender.py.
 */

export type SceneKey = "ok" | "token" | "rate" | "cert";
/** What the gateway does with the item; `lose` fits no scene (L-043). */
export type ActKey = "drop" | "retry" | "auth" | "lose";

export const API_HOST = "ingest.example.com";
export const API_PATH = "/v1/measurements";
/** The Retry-After of the 429 scene, s. */
export const SCENE_RETRY_AFTER = 30;

const READ_AT = Date.UTC(2026, 11, 1, 1, 0, 0);
const OFFSET = 540;

/** The item sent: 1-8's payload with 5-1's quality, wrapped in [ ] as the product sends it. */
export const SENT_ITEM = {
  point_id: "AHU-1.RA-T",
  value: 23.5,
  unit: "degC",
  quality: "good",
  gateway_ts: isoWithOffset(READ_AT, OFFSET),
} as const;

export function bodyJson(): string {
  return JSON.stringify([SENT_ITEM], null, 2);
}

/** The request lines above the body. The token itself is never shown. */
export const REQUEST_LINES: readonly string[] = [
  `POST ${API_PATH}`,
  `Host: ${API_HOST}`,
  "Authorization: Bearer ＊＊＊＊＊＊（トークン）",
  "Content-Type: application/json",
];

export const BODY_RECALL =
  "1-8 で組み、5-1 で quality を足した送るデータです。この製品は、1件ずつ [ ] で囲んで送ります。";

export const ACTS: Readonly<Record<ActKey, string>> = {
  drop: "受け取られた。outbox から消す",
  retry: "outbox に残し、間をおいて送り直す",
  auth: "outbox に残す。トークンを直すまで、送り直しても通らない",
  lose: "outbox から消し、次の値を送る",
};

/** Fixed order of the choices; the first scene's answer is not first. */
export const ACT_ORDER: readonly ActKey[] = ["retry", "lose", "drop", "auth"];

export interface HttpsScene {
  key: SceneKey;
  /** Short name on the tile. */
  label: string;
  /** What happened before the send. */
  scene: string;
  /** What came back: a status code, or none. */
  reply: string;
  /** The status code, or null when the connection stopped before any reply. */
  status: number | null;
  /** Said once the right act is picked. */
  note: string;
}

const outcomeAct: Record<SendOutcome, ActKey> = {
  delivered: "drop",
  retry: "retry",
  auth: "auth",
  reject: "lose",
};

/** The right act: from the engine for a status code; a failed connection is retried. */
export function actOf(scene: HttpsScene): ActKey {
  return scene.status === null ? "retry" : outcomeAct[sendOutcome(scene.status)];
}

const authMinutes = AUTH_RETRY_S / 60;

export const SCENES: readonly HttpsScene[] = [
  {
    key: "ok",
    label: "そのまま送った",
    scene: "ゲートウェイが、AHU-1 の還気温度の1件を、いつもの設定で送りました。",
    reply: "200 OK",
    status: 200,
    note: "200 は「受け取った」という返事です。この1件は、もう送りません。",
  },
  {
    key: "token",
    label: "トークンが古い",
    scene: "管理者が API のトークンを入れ替えましたが、ゲートウェイの設定は古いトークンのままです。",
    reply: "401 Unauthorized",
    status: 401,
    note: `401 は「送り手を確かめられない」という返事です。同じトークンのまま何度送っても通りません。この製品は、トークンの設定を確かめるようログに出し、outbox に残したまま ${authMinutes}分ごとに送り直します。トークンが直れば通ります。`,
  },
  {
    key: "rate",
    label: "送りすぎた",
    scene: "回線が戻った直後で、ためていた値を続けて送っています。",
    reply: `429 Too Many Requests（Retry-After: ${SCENE_RETRY_AFTER}）`,
    status: 429,
    note: `429 は「送るのが多すぎる」という返事です。Retry-After の ${retryAfterWait(SCENE_RETRY_AFTER)}秒を待ってから送り直します。待つあいだ、この1件は outbox に残ります。`,
  },
  {
    key: "cert",
    label: "相手が違う",
    scene: `ゲートウェイと API のあいだの機器が、API のふりをしました。相手が見せた証明書は、${API_HOST} のものではありません。`,
    reply: "状態コードは返らない（証明書を確かめられず、ゲートウェイが接続をやめた）",
    status: null,
    note: "接続をやめたので、この回は JSON もトークンも相手に渡っていません。この製品は回線の失敗と同じに扱い、outbox に残して、あとで本物の API へ送り直します。証明書を確かめない設定だと、この相手にトークンと値を渡してしまいます。",
  },
];

export interface HttpsProgress {
  done: SceneKey[];
  current: HttpsScene | null;
  last: { scene: HttpsScene; right: boolean; pick: ActKey } | null;
  finished: boolean;
}

const isAct = (x: unknown): x is ActKey => typeof x === "string" && Object.hasOwn(ACTS, x);

/** Scenes in order; only a pick for the scene being asked counts (read defensively). */
export function httpsProgress(actions: readonly Record<string, unknown>[]): HttpsProgress {
  const done: SceneKey[] = [];
  let last: HttpsProgress["last"] = null;
  const at = () => SCENES.find((c) => !done.includes(c.key)) ?? null;
  for (const a of actions) {
    const current = at();
    if (!current || a.action !== "act" || a.scene !== current.key || !isAct(a.pick)) continue;
    const right = a.pick === actOf(current);
    if (right) done.push(current.key);
    last = { scene: current, right, pick: a.pick };
  }
  const current = at();
  return { done, current, last, finished: current === null };
}

/** The line after a pick: a wrong one does not tell the right act. */
export function httpsFeedback(last: NonNullable<HttpsProgress["last"]>): string {
  if (last.right) return `そうです。${last.scene.note}`;
  return `「${ACTS[last.pick]}」は、この返事のときの扱いと合いません。返ってきたものをもう一度見て、選び直しましょう。`;
}

/** 「ことば」 of 触る: [word, what it is]. */
export const HTTPS_WORDS: readonly [string, string][] = [
  [
    "HTTPS",
    "相手が本物かを確かめたうえで、やりとりを暗号化し、途中で書き換えられないようにして運ぶ、Web の通信の決まりです。区間C（ゲートウェイ→クラウド）で使います。",
  ],
  ["POST", "相手に本文（ここでは JSON）を渡して、受け取ってもらう要求です。"],
  [
    "状態コード",
    "返事の頭に付く3桁の番号です。2で始まると受け取った、4で始まると送った側に問題がある（待てば通るものと、直さないと通らないものがあります）、5で始まると API の側の不調、という意味です。",
  ],
  ["トークン", "送り手を確かめる合言葉です。要求の Authorization の欄に、Bearer を付けて入れます。"],
  [
    "証明書",
    `相手が本物かを確かめるための証明です。名前（${API_HOST}）と、それを保証する発行元（認証局）が書かれています。本物の API は、証明書と対になる秘密の鍵を持っていることを、つなぐときに示します。`,
  ],
];

/** Shown when the four scenes are done; the 用語's word appears here first, in a sentence (L-013). */
export const HTTPS_DONE =
  "同じ1件でも、返ってきたものによって、消す・間をおいて送り直す・トークンを直す、と扱いが分かれます。どの場面も、ゲートウェイは送る前に API の証明書を確かめています。場面4は確かめられなかったので、送りませんでした。";

/** Versions of the 予想: the status code that came back. */
export interface HttpsVariant {
  id: string;
  holdout?: boolean;
  status: number;
}

export const HTTPS_VARIANTS: readonly HttpsVariant[] = [
  { id: "6-1-a", status: 429 },
  { id: "6-1-b", status: 401 },
  { id: "6-1-h", status: 200, holdout: true },
];

/** The three outcomes the 予想 offers (reject is 6-3's). */
export const PREDICT_LABEL: Readonly<Record<Exclude<SendOutcome, "reject">, string>> = {
  delivered: "受け取られた。もう送らない",
  retry: "時間をおいて、同じ1件を送り直す",
  auth: "トークンを直すまで、送り直しても通らない",
};
const PREDICT_ORDER = ["delivered", "retry", "auth"] as const;

function predictOutcome(v: HttpsVariant): Exclude<SendOutcome, "reject"> {
  const o = sendOutcome(v.status);
  if (o === "reject") throw new Error(`${v.id}: the 予想 does not ask about a set-aside reply`);
  return o;
}

const ANSWER: Readonly<Record<Exclude<SendOutcome, "reject">, (v: HttpsVariant) => string>> = {
  delivered: (v) =>
    `受け取られました。${v.status} は「受け取った」という返事で、この1件は outbox から消します。`,
  retry: (v) =>
    `時間をおいて送り直します。${v.status} は「送るのが多すぎる」という返事です。この製品は、返事に Retry-After があればその秒数（長くても ${RETRY_AFTER_CAP_S}秒）を待ち、届いていない1件は outbox に残します。`,
  auth: (v) =>
    `トークンを直すまで通りません。${v.status} は「送り手を確かめられない」という返事です。この製品は、トークンの設定を確かめるようログに出し、outbox に残したまま ${authMinutes}分ごとに送り直します。`,
};

export function httpsVars(v: HttpsVariant): Record<string, string> {
  const right = predictOutcome(v);
  const others = PREDICT_ORDER.filter((o) => o !== right);
  return {
    code: String(v.status),
    right: PREDICT_LABEL[right],
    o1: PREDICT_LABEL[others[0] as Exclude<SendOutcome, "reject">],
    o2: PREDICT_LABEL[others[1] as Exclude<SendOutcome, "reject">],
    answer: `${ANSWER[right](v)}次の画面で、ほかの返事と見比べましょう。`,
  };
}

/** The 触る screen as text for `npm run sheet`. Texts shown only after a right pick come last. */
export function httpsSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...HTTPS_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "場面のカードの下に、ゲートウェイが送る要求がいつも出ています:",
    "",
    "```http",
    ...REQUEST_LINES,
    "",
    bodyJson(),
    "```",
    "",
    `要求の下の一言: 「${BODY_RECALL}」`,
    "",
    "場面のカードが次の順に1枚ずつ出ます。カードには、場面と「返ってきたもの」が書かれています。「ゲートウェイは、この1件をどうする？」を4つの中から選びます（どの場面にも当てはまらない選択肢が1つあります）。違うときは「選び直しましょう。」と返り、同じカードで選び直します。",
    "",
    `- 選択肢: ${ACT_ORDER.map((k) => `「${ACTS[k]}」`).join("・")}`,
    "",
    ...SCENES.map((c, i) => `${i + 1}. ${c.scene} 返ってきたもの: ${c.reply}`),
    "",
    "選んだあとに出る文（正しく選んだときだけ出ます）:",
    "",
    ...SCENES.map((c, i) => `${i + 1}. 「そうです。${c.note}」`),
    "",
    `4枚とも終えると: 「4つの場面で、1件の扱いを選びました。${HTTPS_DONE}」`,
  ].join("\n");
}

/** The stage figures of 予想 and 確認 as text (L-053). */
export function httpsSheetStage(v: HttpsVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      "- 値の道のり: ①センサー → ②制御盤 → ③ゲートウェイ（中に outbox）→ ④クラウド。区間A・B は通った、いまは区間C",
      `- ゲートウェイ → API（${API_HOST}）: AHU-1 の還気温度の1件を HTTPS で送った`,
      `- API → ゲートウェイ: 状態コード ${v.status}`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    "- ゲートウェイ → 社内の API（HTTPS）",
    "- API の証明書: 社内の認証局が発行",
    "- 認証局の証明書のファイル: 情報システム部から受け取れる（ゲートウェイ機に置ける）",
  ].join("\n");
}
