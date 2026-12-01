import { exposesSecret, redact } from "../../../engine";

/**
 * Unit 8-2 「トークンはどこに置く？」: lines of a settings file, one at a time; for each the
 * learner picks whether it may stay as written or its secret must go out of the file and
 * only an environment variable's name stays. Which lines hold a secret comes from
 * src/engine/secret.ts (exposesSecret); the log line comes from redact (redact.py).
 * The product forms follow facility-point-gateway's config/models.py (token_env,
 * password_env) and config/gateway.example.yaml.
 */

export type LineKey = "base" | "token" | "verify" | "urlcred" | "ca" | "opcua";
/** `mask` fits no line (L-043). */
export type ChoiceKey = "move" | "keep" | "mask";

/** A made-up token used only in this unit. */
export const DEMO_TOKEN = "tk_7f3a9c2e";
export const DEMO_PASSWORD = "pa55-word";

export interface SettingLine {
  key: LineKey;
  /** Where the line sits in gateway.yaml. */
  where: string;
  /** The YAML key and value as the AI wrote them. */
  yamlKey: string;
  value: string;
  /** The line after the right pick (the product's form). */
  fixed: string;
  /** Said once the right choice is picked. */
  note: string;
}

export const CHOICES: Readonly<Record<ChoiceKey, string>> = {
  move: "中身はゲートウェイ機の中に置き、ここには環境変数の名前を書く",
  keep: "秘密ではないので、このまま書いてよい",
  mask: "中身を ＊＊＊ に書き換えて、このファイルに置く",
};
/** Fixed order; the first line's answer is not first. */
export const CHOICE_ORDER: readonly ChoiceKey[] = ["move", "mask", "keep"];

export const LINES: readonly SettingLine[] = [
  {
    key: "base",
    where: "api:",
    yamlKey: "base_url",
    value: "https://ingest.example.com/v1",
    fixed: "base_url: https://ingest.example.com/v1",
    note: "送り先の住所は、秘密ではありません。見られても、トークンがなければ送れません。",
  },
  {
    key: "token",
    where: "api: auth:",
    yamlKey: "token",
    value: DEMO_TOKEN,
    fixed: "token_env: GATEWAY_API_TOKEN",
    note: "トークンの中身そのものです。この製品の欄は token_env で、中身を入れた環境変数の名前を書きます。token: と書くと、設定の読み込みが誤りになり、ゲートウェイは起動しません。",
  },
  {
    key: "verify",
    where: "api:",
    yamlKey: "verify_tls",
    value: "true",
    fixed: "verify_tls: true",
    note: "証明書を確かめる設定です（6-1）。秘密ではありません。",
  },
  {
    key: "urlcred",
    where: "api:",
    yamlKey: "base_url",
    value: `https://gw:${DEMO_TOKEN}@ingest.example.com/v1`,
    fixed: "base_url: https://ingest.example.com/v1 と token_env: GATEWAY_API_TOKEN",
    note: "住所の中の gw: と @ のあいだに、トークンが入っています。この製品は、住所に名前と合言葉を入れると、設定の読み込みが誤りになって起動せず、token_env を使うよう案内します。",
  },
  {
    key: "ca",
    where: "api:",
    yamlKey: "ca_cert",
    value: "/etc/facility-point-gateway/internal-ca.pem",
    fixed: "ca_cert: /etc/facility-point-gateway/internal-ca.pem",
    note: "社内の認証局の証明書の置き場所です（6-1）。証明書は配るためのもので、秘密ではありません。対になる秘密の鍵は別のもので、こちらは秘密です。",
  },
  {
    key: "opcua",
    where: "opcua: servers: r1_ctrl: auth:（冷凍機 R-1 の制御盤）",
    yamlKey: "password",
    value: DEMO_PASSWORD,
    fixed: "password_env: GATEWAY_OPCUA_PASSWORD",
    note: "OPC UA のサーバーにログインするパスワードです。トークンと同じく、password_env に環境変数の名前を書きます。",
  },
];

/** The right choice of a line, from the engine. */
export function choiceOf(line: SettingLine): ChoiceKey {
  return exposesSecret(line.yamlKey, line.value) ? "move" : "keep";
}

export const lineText = (l: SettingLine) => `${l.yamlKey}: ${l.value}`;

export interface SecretProgress {
  done: LineKey[];
  current: SettingLine | null;
  last: { line: SettingLine; right: boolean; pick: ChoiceKey } | null;
  finished: boolean;
}

const isChoice = (x: unknown): x is ChoiceKey => typeof x === "string" && Object.hasOwn(CHOICES, x);

export function secretProgress(actions: readonly Record<string, unknown>[]): SecretProgress {
  const done: LineKey[] = [];
  let last: SecretProgress["last"] = null;
  const at = () => LINES.find((l) => !done.includes(l.key)) ?? null;
  for (const a of actions) {
    const current = at();
    if (!current || a.action !== "place" || a.line !== current.key || !isChoice(a.pick)) continue;
    const right = a.pick === choiceOf(current);
    if (right) done.push(current.key);
    last = { line: current, right, pick: a.pick };
  }
  const current = at();
  return { done, current, last, finished: current === null };
}

export function secretFeedback(last: NonNullable<SecretProgress["last"]>): string {
  if (last.right) return `そうです。${last.line.note}`;
  if (last.pick === "mask")
    return "＊＊＊ に書き換えると、ゲートウェイも中身を読めず、API に送れません。この行をもう一度見て、選び直しましょう。";
  return "この行の扱いとは合いません。値の中身をもう一度見て、選び直しましょう。";
}

/** Where the secrets live after the edits (deploy/facility-point-gateway.service). */
export const SECRETS_FILE = "/etc/facility-point-gateway/secrets.env";
export const SECRETS_LINES: readonly string[] = [
  `GATEWAY_API_TOKEN=${DEMO_TOKEN}`,
  `GATEWAY_OPCUA_PASSWORD=${DEMO_PASSWORD}`,
];

/** A log line that happened to carry the token, before and after redact.py's mask. */
export const LOG_RAW = `send headers: Authorization: Bearer ${DEMO_TOKEN}`;
export const LOG_MASKED = redact(LOG_RAW, [DEMO_TOKEN, DEMO_PASSWORD]);

/** 「ことば」 of 触る. */
export const SECRET_WORDS: readonly [string, string][] = [
  [
    "トークン",
    "API が送り手を確かめる合言葉です（6-1）。知っている人はだれでも、そのゲートウェイとして送れます。",
  ],
  ["gateway.yaml", "この製品の設定ファイルです。手順書に貼られたり、共有フォルダで何人もが開いたりします。"],
  [
    "secrets.env",
    "ゲートウェイ機の中で、root だけが読めるようにしたファイルです。ゲートウェイを起動するときに読みます。",
  ],
  ["伏せ字", "ログに出る文の中の秘密を、***REDACTED*** に置き換えることです。"],
];

/** Shown when every line is placed (the 用語's word in a sentence, L-013). */
export const SECRET_DONE =
  "秘密の中身は、ゲートウェイ機の中の secrets.env に置き、起動するときに環境変数としてゲートウェイに渡します。gateway.yaml に残るのは、その名前です。環境変数も、同じ機械のほかのプログラムから見えることがあるので、ゲートウェイ機に入れる人を絞ります。";

/** Versions of the 予想: the line of the file the question shows. */
export interface SecretVariant {
  id: string;
  holdout?: boolean;
  yamlKey: string;
  value: string;
}

export const SECRET_VARIANTS: readonly SecretVariant[] = [
  { id: "8-2-a", yamlKey: "token", value: DEMO_TOKEN },
  { id: "8-2-b", yamlKey: "token_env", value: "GATEWAY_API_TOKEN" },
  {
    id: "8-2-h",
    holdout: true,
    yamlKey: "base_url",
    value: `https://gw:${DEMO_TOKEN}@ingest.example.com/v1`,
  },
];

/** The 予想's file: the api section with the variant's line. */
export function variantYaml(v: SecretVariant): string[] {
  const auth =
    v.yamlKey === "base_url" ? [] : ["  auth:", "    type: bearer", `    ${v.yamlKey}: ${v.value}`];
  const base = v.yamlKey === "base_url" ? v.value : "https://ingest.example.com/v1";
  return ["api:", `  base_url: ${base}`, ...auth];
}

export function secretVars(v: SecretVariant): Record<string, string> {
  const shows = exposesSecret(v.yamlKey, v.value);
  const answer = shows
    ? v.yamlKey === "base_url"
      ? `送れます。住所の gw: と @ のあいだの ${DEMO_TOKEN} が、トークンの中身です。共有フォルダを開ける人はだれでも、この中身で API に送れます。`
      : `送れます。${v.yamlKey}: の右の ${v.value} が、トークンの中身そのものです。共有フォルダを開ける人はだれでも、この中身で API に送れます。`
    : `送れません。${v.value} は、トークンの中身を入れた環境変数の名前です。中身は、ゲートウェイ機の中で別に渡します。`;
  return {
    right: shows ? "送れる" : "送れない",
    wrong: shows ? "送れない" : "送れる",
    answer: `${answer}次の画面で、設定ファイルの行を1つずつ見ていきましょう。`,
  };
}

/** The 触る screen as text for `npm run sheet`. */
export function secretSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SECRET_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "AI が書いた gateway.yaml の行が、次の順に1枚ずつ出ます。「この行は？」を3つの中から選びます（どの行にも当てはまらない選択肢が1つあります）。違うときは「選び直しましょう。」と返り、同じ行で選び直します。",
    "",
    `- 選択肢: ${CHOICE_ORDER.map((k) => `「${CHOICES[k]}」`).join("・")}`,
    "",
    ...LINES.map((l, i) => `${i + 1}. （${l.where} の中）${lineText(l)}`),
    "",
    "選んだあとに出る文（正しく選んだときだけ出ます）:",
    "",
    ...LINES.map(
      (l, i) => `${i + 1}. 「そうです。${l.note}」${choiceOf(l) === "move" ? ` 直した行: ${l.fixed}` : ""}`,
    ),
    "",
    "全部の行を終えると、次の2つが出ます:",
    "",
    `- ${SECRETS_FILE}（root だけが読める）の中: ${SECRETS_LINES.join("・")}`,
    `- ログに出る文の伏せ字: 「${LOG_RAW}」 → 「${LOG_MASKED}」`,
    "",
    `最後の文: 「${SECRET_DONE}」`,
  ].join("\n");
}

/** The stage figures of 予想 and 確認 as text (L-053). */
export function secretSheetStage(v: SecretVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）: チームの共有フォルダにある gateway.yaml の一部",
      "",
      "```yaml",
      ...variantYaml(v),
      "```",
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    "- チームの共有フォルダ: gateway.yaml（3人が開ける）",
    "- ゲートウェイ機: 検証用の1台（3人がログインして試す）",
    "- 管理者: API のトークンを渡す",
  ].join("\n");
}
