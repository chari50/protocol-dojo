import {
  GUARDS,
  type Guard,
  type GuardOutcome,
  type GuardSet,
  stopAt,
  type WriteAttempt,
} from "../../../engine";

/**
 * Unit 8-4 「書き込みを止める3つの守り」: the gateway's own code, the network rule and the
 * device's user permissions each stop writes from a different way in. Every outcome comes from
 * src/engine/guards.ts `stopAt`.
 *
 * 予想: UPS-1 (SNMP, 192.0.2.40 — 4-8's assignment) and a SET. 触る: the OPC UA server of 1-7・
 * 3-7 (192.0.2.30:4840) and five exchanges about AHU-1. 確認: R-1 (OPC UA, 5-1・5-8). The scenes
 * differ on purpose (L-175・L-317).
 */

// ---------------------------------------------------------------- 触る

export interface TouchAttempt extends WriteAttempt {
  id: string;
  label: string;
}

export const TOUCH_ATTEMPTS: readonly TouchAttempt[] = [
  {
    id: "read",
    label: "GW-1 のゲートウェイが、GW-1 のユーザーで、AHU-1 の給気温度を読む",
    from: "gw-program",
    user: "gateway",
    op: "read",
  },
  {
    id: "bad-build",
    label: "書き込みの処理を足したゲートウェイの版を、GW-1 に配ろうとする",
    from: "gw-program",
    user: "gateway",
    op: "write",
  },
  {
    id: "tool",
    label: "保守の人が、GW-1 の機械で試験の道具を動かし、GW-1 のユーザーで設定値を書く",
    from: "gw-machine",
    user: "gateway",
    op: "write",
  },
  {
    id: "copied",
    label: "事務のパソコンが、漏れた GW-1 のユーザーとパスワードで、設定値を書く",
    from: "other-machine",
    user: "gateway",
    op: "write",
  },
  {
    id: "admin",
    label: "事務のパソコンが、管理者のユーザーで、設定値を書く",
    from: "other-machine",
    user: "admin",
    op: "write",
  },
];

export const GUARD_LABEL: Record<Guard, string> = {
  gateway: "ゲートウェイ",
  network: "送り元",
  device: "相手の機器（サーバー）",
};

export const OUTCOME_TEXT: Record<GuardOutcome, string> = {
  read: "読める",
  gateway: "CI で止まり、配られない",
  network: "送り元の守りで止まる",
  device: "サーバーが断る",
  written: "書き換わる",
};

export const ALL_ON: GuardSet = { gateway: true, network: true, device: true };

export interface GuardsTouch {
  guards: GuardSet;
  /** Guards the learner has taken off at least once. */
  done: Guard[];
  all: boolean;
}

export function guardsTouch(actions: readonly Record<string, unknown>[]): GuardsTouch {
  const g: Record<Guard, boolean> = { ...ALL_ON };
  const done: Guard[] = [];
  for (const a of actions) {
    if (
      a.action !== "guard" ||
      !(GUARDS as readonly unknown[]).includes(a.guard) ||
      typeof a.on !== "boolean"
    )
      continue;
    const k = a.guard as Guard;
    g[k] = a.on;
    if (!a.on && !done.includes(k)) done.push(k);
  }
  return { guards: g, done, all: done.length === GUARDS.length };
}

export const outcomeOf = (a: WriteAttempt, g: GuardSet) => stopAt(a, g);

/** The sentence under the table (engine outcomes only). */
export function guardsNote(g: GuardSet): string {
  const off = GUARDS.filter((k) => !g[k]);
  const writes = TOUCH_ATTEMPTS.filter((a) => a.op === "write");
  const through = writes.filter((a) => stopAt(a, g) === "written");
  if (off.length === 0)
    return `3つの守りがそろっています。読むやりとりは通り、${writes.length}つの書き込みは、3つの守りのどれかで止まりました。`;
  const head = `外した守り: ${off.map((k) => GUARD_LABEL[k]).join("・")}。`;
  const changed = writes
    .filter((a) => stopAt(a, g) !== stopAt(a, ALL_ON))
    .map(
      (a) =>
        `「${short(a)}」は、「${OUTCOME_TEXT[stopAt(a, ALL_ON)]}」から「${OUTCOME_TEXT[stopAt(a, g)]}」に変わりました。`,
    )
    .join("");
  const tail =
    through.length === 0
      ? "書き換わるやりとりは、まだありません。読むやりとりは、どの守りを外しても読めます。"
      : `書き換わるやりとりが${through.length}つあります。読むやりとりは、どの守りを外しても読めます。`;
  return `${head}${changed || "止まる場所が変わったやりとりはありません。"}${tail}`;
}

const SHORT: Record<string, string> = {
  "bad-build": "書き込みを足した版",
  tool: "GW-1 の機械の試験の道具",
  copied: "漏れたパスワードの事務のパソコン",
  admin: "管理者のユーザーの事務のパソコン",
};
const short = (a: WriteAttempt & { id?: string }) => SHORT[a.id ?? ""] ?? "";

export const TASKS = [
  { id: "gateway", title: "ゲートウェイの守りを外す" },
  { id: "network", title: "送り元の守りを外す" },
  { id: "device", title: "相手の機器（サーバー）の守りを外す" },
] as const;

/** 「ことば」 of 触る. */
export const GUARD_WORDS: readonly [string, string][] = [
  [
    "ゲートウェイの守り",
    "GW-1 のプログラムに、書き込みを送る処理を置かない守りです（8-3）。処理を足した版は、作るときの検査（CI）で止まり、GW-1 に配られません。",
  ],
  [
    "送り元の守り",
    "サーバーが、4840 番への通信を GW-1 の機械（192.0.2.10）からだけ受け付ける守りです。GW-1 とサーバーは同じネットにいるので、送り元はサーバーの側で絞ります。SNMP のように UDP で送る通信は送り元のアドレスを偽れるので、この守りだけでは確実とは言えません。",
  ],
  [
    "相手の機器（サーバー）の守り",
    "サーバーに作った GW-1 のユーザーに、読むことだけを許す守りです。問いの UPS-1 で、GW-1 の合言葉に読むことだけを許す設定にあたります。管理者のユーザーは別にあり、設定を変える作業のときに、決めた機械から使います。",
  ],
  ["試験の道具", "保守の人が、値を見たり書き換えたりするのに使う道具です。GW-1 の機械でも動かせます。"],
];

export const GUARD_PREMISE =
  "問いとは別の機器です。GW-1 は、OPC UA のサーバー（192.0.2.30 の 4840 番）から、AHU-1 の値を読んでいます。表の5つのやりとりが、3つの守りのどこで止まるかを見ます。守りは、やりとりが通る順（ゲートウェイ → 送り元 → 相手の機器）に並んでいます。";

export const GUARD_DONE =
  "3つの守りを1つずつ外しました。送り元か相手の機器の守りを外すと、書き換わるやりとりが出ました。ゲートウェイの守りを外したときは、相手の機器の守りが代わりに止めました。";

export const GUARD_PRODUCT =
  "facility-point-gateway は、どのプロトコルでも、書き込み・SET・メソッド呼び出しの処理を持たない作りにしています。書き込みが入った版は、この製品の CI で止まります。1つ目の検査（scripts/check_no_bacnet_writes.sh）は字面で、2つ目の検査（scripts/check_readonly_ast.py）は構文を読んで、書き込みを探します。字面の検査は事故を止めるためのもので、わざと隠した書き込みは、2つ目の検査とコードの見直しが受け持つ、と製品の説明に書かれています。OPC UA のサーバーにはユーザー名とパスワード（パスワードは環境変数）でつなげます。SNMP は v2c と v3 に対応し、v3 では利用者の名前と鍵（鍵は環境変数）でつなぎます。そのユーザーに何を許すかは、この製品では決めず、相手の機器の側で決めます。";

// ---------------------------------------------------------------- 予想

export interface GuardsVariant {
  id: string;
  holdout?: boolean;
  /** Who sends the SET. */
  from: "gw-machine" | "other-machine";
  /** Whether UPS-1 allows only reading for GW-1's SNMP access setting. */
  readOnly: boolean;
  /** Whether UPS-1 accepts only GW-1's machine (the 送り元の守り). Defaults to true. */
  network?: boolean;
}

export const GUARDS_VARIANTS: readonly GuardsVariant[] = [
  { id: "8-4-a", from: "gw-machine", readOnly: true },
  { id: "8-4-b", from: "other-machine", readOnly: false },
  { id: "8-4-h", holdout: true, from: "other-machine", readOnly: true, network: false },
];

export const PREDICT_CHOICE: Record<GuardOutcome, string> = {
  read: "読める",
  gateway: "ゲートウェイの守りで止まる",
  network: "送り元の守りで止まる",
  device: "相手の機器（UPS-1）の守りで止まる",
  written: "止まらずに書き換わる",
};

const predictAttempt = (v: GuardsVariant): WriteAttempt => ({ from: v.from, user: "gateway", op: "write" });
export const predictGuards = (v: GuardsVariant): GuardSet => ({
  gateway: true,
  network: v.network ?? true,
  device: v.readOnly,
});

export const predictOutcome = (v: GuardsVariant) => stopAt(predictAttempt(v), predictGuards(v));

/** The two plausible misreadings shown beside the answer. */
const NEAR: Record<GuardOutcome, [GuardOutcome, GuardOutcome]> = {
  device: ["gateway", "network"],
  network: ["device", "written"],
  written: ["gateway", "network"],
  gateway: ["device", "network"],
  read: ["gateway", "written"],
};

const WHO: Record<GuardsVariant["from"], string> = {
  "gw-machine": "保守の人が、GW-1 の機械で試験の道具を動かし、GW-1 と同じ合言葉で SET を送った",
  "other-machine": "事務のパソコンから、漏れた GW-1 の合言葉で SET を送った",
};

const WHY: Record<GuardOutcome, (v: GuardsVariant) => string> = {
  device: (v) =>
    v.from === "gw-machine"
      ? "試験の道具は GW-1 のプログラムではないので、ゲートウェイの守りは通ります。GW-1 の機械から出るので、送り元の守りも通ります。UPS-1 は GW-1 の合言葉に読むことだけを許しているので、SET を断ります。"
      : "事務のパソコンから出た SET は、GW-1 のプログラムを通らずに UPS-1 へ向かいます。UPS-1 には送り元の守りがないので、SET は UPS-1 まで届きます。UPS-1 は GW-1 の合言葉に読むことだけを許しているので、SET を断ります。",
  network: () =>
    "事務のパソコンから出た SET は、GW-1 のプログラムを通らずに UPS-1 へ向かいます。UPS-1 は 161番への通信を GW-1 の機械からだけ受け付けるので、送り元の守りで止まります。この合言葉には書くことも許していますが、SET はその手前で止まります。ただし SNMP は UDP なので、送り元のアドレスを偽った SET は、この守りを通ることがあります。",
  written: () =>
    "試験の道具は GW-1 のプログラムではなく、GW-1 の機械から出るので、ゲートウェイの守りも送り元の守りも通ります。UPS-1 はこの合言葉に書くことも許しているので、値が書き換わります。",
  gateway: () => "",
  read: () => "",
};

export function guardsVars(v: GuardsVariant): Record<string, string> {
  const o = predictOutcome(v);
  const [w1, w2] = NEAR[o];
  const right = PREDICT_CHOICE[o];
  return {
    who: WHO[v.from],
    perm: v.readOnly ? "読むことだけを許す" : "読むことも書くことも許す",
    src:
      (v.network ?? true)
        ? "UPS-1 は GW-1 の機械からだけ受け付ける"
        : "なし（UPS-1 はどの機械からも受け付ける）",
    right,
    w1: PREDICT_CHOICE[w1],
    w2: PREDICT_CHOICE[w2],
    answer: `答えは「${right}」です。${WHY[o](v)}次の画面で、守りを1つずつ外して、どこで止まるかを見ましょう。`,
  };
}

export function predictLines(v: GuardsVariant): string[] {
  const x = guardsVars(v);
  return [
    "ゲートウェイの守り: GW-1 のプログラムは SET を送らない",
    `送り元の守り: ${x.src}`,
    `相手の機器の守り: UPS-1 は、GW-1 の SNMP の合言葉に${x.perm}`,
    "試験の道具: 保守の人が GW-1 の機械で動かす、GW-1 のプログラムとは別の道具",
    `いま: ${x.who}`,
  ];
}

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "設備のネット 192.0.2.0/24: GW-1（.10）・中央監視の端末（.60）・R-1",
  "R-1 は、4840 番への通信を 192.0.2.0/24 の機械から受け付ける",
  "R-1 のユーザー: 管理者／読むことだけを許したユーザー",
];

/**
 * The 確認 scene as the engine sees it: another machine on the same /24 (so R-1's source
 * check lets it through, as if that guard were off) writes with GW-1's user, which is an
 * administrator (no read-only guard). Unit tests check it matches no 予想 version and no 触る
 * row with one guard taken off (L-117・L-317).
 */
export const CHECK_SCENE: { attempt: WriteAttempt; guards: GuardSet } = {
  attempt: { from: "other-machine", user: "gateway", op: "write" },
  guards: { gateway: true, network: false, device: false },
};

/** The picture beside the 用語 question: one device, two users with different rights. */
export const TERM_LINES: readonly string[] = [
  "R-1 の管理者のユーザー → 読む・書く・設定を変える",
  "R-1 の GW-1 用のユーザー → 読むだけ",
];

// ---------------------------------------------------------------- sheet

export function guardsSheetStage(v: GuardsVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

const rowsText = (g: GuardSet) =>
  TOUCH_ATTEMPTS.map((a) => `${a.label} → ${OUTCOME_TEXT[stopAt(a, g)]}`).join(" / ");

export function guardsSheetTouch(): string {
  const offOne = (k: Guard): GuardSet => ({ ...ALL_ON, [k]: false });
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...GUARD_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${GUARD_PREMISE}`,
    "",
    `ボタン: 守り ${GUARDS.map((k) => `「${GUARD_LABEL[k]}」`).join("・")}（押すたびに、守りを外す・戻すが切り替わる）。押すと、表の「どこで止まるか」と、下の文が変わります。`,
    "",
    `守りが3つともあるときの表: ${rowsText(ALL_ON)}`,
    `その下の文: 「${guardsNote(ALL_ON)}」`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "選んだあとに出る文（ボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...GUARDS.map(
      (k) => `- 「${GUARD_LABEL[k]}」だけを外すと: ${rowsText(offOne(k))}。下に「${guardsNote(offOne(k))}」`,
    ),
    `- 3つためすと: 「${GUARD_DONE}」`,
  ].join("\n");
}
