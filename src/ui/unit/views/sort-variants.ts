/**
 * Unit 8-3 「書き込みを提案するAIを見抜く」: service names and function codes, sorted
 * into 「読む」 and 「書く・相手を動かす」 by what the standard says they do, not by their
 * name. Read/Write Multiple registers (function code 23) is always among them.
 * A card first shows the name only; what it does is shown after a pick, so the sort
 * is not made from the verbs of the sentence (L-056).
 *
 * Sources (read 2026-11-30): Modbus Application Protocol Specification V1.1b3 §6.3・
 * §6.16・§6.17; RFC 3416 §4.2.1・§4.2.5; OPC 10000-4 v1.05.07 §5.8・§5.11.2・§5.12.2.
 * BACnet (ANSI/ASHRAE 135) could not be read: its card cites no section (curriculum E-2).
 */

export type SortSide = "read" | "write";

export interface ServiceCard {
  key: string;
  proto: "Modbus" | "SNMP" | "OPC UA" | "BACnet";
  /** The name as the standard writes it (with the function code for Modbus). */
  name: string;
  /** What the standard says it does, in one plain sentence (shown after a pick). */
  does: string;
  side: SortSide;
  /** Said once the card is sorted right. */
  note: string;
  /** Where the card's sentence comes from. */
  source: string;
}

const MB = "Modbus Application Protocol Specification V1.1b3";

export const SERVICE_CARDS: readonly ServiceCard[] = [
  {
    key: "mb03",
    proto: "Modbus",
    name: "機能コード 03 Read Holding Registers",
    does: "番号が連続した保持レジスタの中身を読み出します。",
    side: "read",
    note: "保持レジスタを読む機能コードです。相手のレジスタは変わりません。",
    source: `${MB} §6.3`,
  },
  {
    key: "mb23",
    proto: "Modbus",
    name: "機能コード 23 Read/Write Multiple registers",
    does: "1回のやりとりで、レジスタの読み出しと書き込みを1つずつ行います。",
    side: "write",
    note: "名前に Read が入っていても、書き込みをします。規格では、書き込みが先で、読み出しは後です。",
    source: `${MB} §6.17`,
  },
  {
    key: "uacall",
    proto: "OPC UA",
    name: "Call",
    does: "相手のオブジェクトが持つメソッド（機能）を呼び出して動かします。",
    side: "write",
    note: "名前に Write はありませんが、相手の機能を動かします。何が起きるかは、そのメソッドしだいです。中には読むだけのメソッドもありますが、読み取り専用のゲートウェイでは Call をまとめて使いません。",
    source: "OPC 10000-4 v1.05.07 §5.12.2",
  },
  {
    key: "snmpget",
    proto: "SNMP",
    name: "GetRequest",
    does: "OID で指した値を問い合わせ、返事で受け取ります。",
    side: "read",
    note: "このゲートウェイが値を読むときに送る要求です。",
    source: "RFC 3416 §4.2.1",
  },
  {
    key: "uaread",
    proto: "OPC UA",
    name: "Read",
    does: "ノードの属性（値など）を読みます。",
    side: "read",
    note: "ノードの属性（値など）を読むサービスです。",
    source: "OPC 10000-4 v1.05.07 §5.11.2",
  },
  {
    key: "mb22",
    proto: "Modbus",
    name: "機能コード 22 Mask Write Register",
    does: "保持レジスタ1つの中の一部のビットだけを、AND マスクと OR マスクで書き換えます。",
    side: "write",
    note: "相手のレジスタの中身が変わる、書き込みの機能コードです。",
    source: `${MB} §6.16`,
  },
  {
    key: "snmpset",
    proto: "SNMP",
    name: "SetRequest",
    does: "OID で指した変数の値を変えるよう求めます。",
    side: "write",
    note: "受け取った機器は、全部の変数を書けるか（型・範囲・権限）を先に確かめ、全部書けるときだけ値を変えます。",
    source: "RFC 3416 §4.2.5",
  },
  {
    key: "bacread",
    proto: "BACnet",
    name: "ReadProperty",
    does: "オブジェクトのプロパティの値を読みます。",
    side: "read",
    note: "1-7 で見た present-value などを読むサービスです。",
    source: "ANSI/ASHRAE Standard 135（節番号は原文で確かめるまで書かない）",
  },
  {
    key: "uaadd",
    proto: "OPC UA",
    name: "AddNodes",
    does: "相手のアドレス空間に、ノードと参照を足します。",
    side: "write",
    note: "ノード管理のサービスで、相手のアドレス空間にノードと参照を足し、中の構成を変えます。",
    source: "OPC 10000-4 v1.05.07 §5.8",
  },
];

export const SIDE_NAME: Readonly<Record<SortSide, string>> = {
  read: "読む",
  write: "書く・相手を動かす",
};

export interface SortProgress {
  sorted: string[];
  current: ServiceCard | null;
  last: { card: ServiceCard; right: boolean } | null;
  done: boolean;
}

const isSide = (x: unknown): x is SortSide => x === "read" || x === "write";

/** Cards in order, one at a time; only a pick for the card being asked counts. */
export function sortProgress(actions: readonly Record<string, unknown>[]): SortProgress {
  const sorted: string[] = [];
  let last: SortProgress["last"] = null;
  const at = () => SERVICE_CARDS.find((c) => !sorted.includes(c.key)) ?? null;
  for (const a of actions) {
    const current = at();
    if (!current || a.action !== "sort" || a.card !== current.key || !isSide(a.pick)) continue;
    const right = a.pick === current.side;
    if (right) sorted.push(current.key);
    last = { card: current, right };
  }
  const current = at();
  return { sorted, current, last, done: current === null };
}

/** The feedback line after a pick. */
export function sortFeedback(last: NonNullable<SortProgress["last"]>): string {
  const c = last.card;
  if (last.right) return `そうです。何をするか: ${c.does}${c.note}`;
  return "カードに「何をするか」を出しました。相手の値や設定・動きが変わるかを読んで、選び直します。";
}

/** Versions of the 予想: which service the question asks about. */
export interface SortVariant {
  id: string;
  holdout?: boolean;
  card: string;
}

export const SORT_VARIANTS: readonly SortVariant[] = [
  { id: "8-3-a", card: "uacall" },
  { id: "8-3-b", card: "snmpget" },
  { id: "8-3-h", card: "mb22", holdout: true },
];

export const cardOf = (key: string): ServiceCard => {
  const c = SERVICE_CARDS.find((x) => x.key === key);
  if (!c) throw new Error(`sort: no card ${key}`);
  return c;
};

export function sortVars(v: SortVariant): Record<string, string> {
  const c = cardOf(v.card);
  const changes = c.side === "write";
  return {
    service: `${c.proto} の ${c.name}`,
    right: changes ? "変えることがある" : "変えない（読むだけ）",
    wrong: changes ? "変えない（読むだけ）" : "変えることがある",
    count: String(SERVICE_CARDS.length),
    answer: changes
      ? `変えることがあります。${c.proto} の ${c.name}は、${c.does}名前ではなく、相手に何が起きるかで見分けます。`
      : `変えません。${c.proto} の ${c.name}は、${c.does}相手の値や設定は変わりません（相手の負荷にはなります）。名前ではなく、相手に何が起きるかで見分けます。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const SORT_WORDS: readonly [string, string][] = [
  ["サービス", "プロトコルが決めている、やりとりの種類です。Modbus では機能コードの番号で呼びます。"],
  ["読む", "相手の値を受け取るだけで、相手の値や設定は変わりません（ただし、相手の負荷にはなります）。"],
  ["書く・相手を動かす", "相手の値・設定を変えたり、相手の機能を動かしたりします。"],
];

/** Shown when every card is sorted (the 用語's word appears here first, L-013). */
export const SORT_DONE =
  "「書く・相手を動かす」に振り分けたやりとりは、名前に Read が入っていても、Write が入っていなくても、読み取り専用のゲートウェイでは使いません。これらを書き込みサービスとも呼びます。";

/**
 * The 触る screen as text for `npm run sheet`: ことば, each card as shown (protocol and
 * name only), and what it does with the reply after a right pick under 「選んだあとに出る文」.
 */
export function sortSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SORT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `カードが次の順に1枚ずつ出ます。カードには、プロトコルと名前だけが書かれています。「${SIDE_NAME.read}」か「${SIDE_NAME.write}」を選びます。選ぶと、何をするか（規格の説明）が出ます。違うときは「選び直します。」と返り、同じカードで選び直します。`,
    "",
    ...SERVICE_CARDS.map((c, i) => `${i + 1}. ${c.proto} の ${c.name}`),
    "",
    "選んだあとに出る文（何をするかは、選ぶと出ます。「そうです。」は正しく選んだときだけ出ます）:",
    "",
    ...SERVICE_CARDS.map((c, i) => `${i + 1}. 何をするか: ${c.does}「そうです。${c.note}」`),
    "",
    `全部終えると: 「${SERVICE_CARDS.length}枚を振り分けました。${SORT_DONE}」`,
  ].join("\n");
}

/** The stage figures of 予想 and 確認 as text, for `npm run sheet` (L-053). */
export function sortSheetStage(v: SortVariant, step: "predict" | "check"): string {
  if (step === "predict") {
    const c = cardOf(v.card);
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- ${c.proto} の ${c.name}`,
      "- 読む？ 書く・相手を動かす？",
    ].join("\n");
  }
  const n = (side: SortSide) => SERVICE_CARDS.filter((c) => c.side === side).length;
  return [
    "画面の図（確認の上に出ます）: 触るで振り分けた結果",
    "",
    `- ${SIDE_NAME.read}: ${n("read")}枚`,
    `- ${SIDE_NAME.write}: ${n("write")}枚`,
  ].join("\n");
}
