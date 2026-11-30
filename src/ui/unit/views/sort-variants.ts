/**
 * Unit 8-3 「書き込みを提案するAIを見抜く」: service names and function codes, sorted
 * into 「読む」 and 「書く・相手を動かす」 by what the standard says they do, not by their
 * name. Read/Write Multiple registers (function code 23) is always among them.
 *
 * Sources (read 2026-11-30): Modbus Application Protocol Specification V1.1b3 §6.3・
 * §6.5・§6.12・§6.16・§6.17; RFC 3416 §4.2.1・§4.2.5; OPC 10000-4 v1.05.07 §5.8・
 * §5.11.2・§5.11.4・§5.12.2. BACnet (ANSI/ASHRAE 135) could not be read: its two cards
 * cite no section (curriculum E-2).
 */

export type SortSide = "read" | "write";

export interface ServiceCard {
  key: string;
  proto: "Modbus" | "SNMP" | "OPC UA" | "BACnet";
  /** The name as the standard writes it (with the function code for Modbus). */
  name: string;
  /** What the standard says it does, in one plain sentence (shown on the card). */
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
    does: "続いた保持レジスタの中身を読み出します。",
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
    key: "snmpget",
    proto: "SNMP",
    name: "GetRequest",
    does: "OID で指した値を問い合わせ、返事で受け取ります。",
    side: "read",
    note: "ゲートウェイが値を読むときに送る要求です。",
    source: "RFC 3416 §4.2.1",
  },
  {
    key: "uacall",
    proto: "OPC UA",
    name: "Call",
    does: "相手のオブジェクトが持つメソッド（機能）を呼び出して動かします。",
    side: "write",
    note: "名前に Write はありませんが、相手の機能を動かします。何が起きるかは、そのメソッドしだいです。",
    source: "OPC 10000-4 v1.05.07 §5.12.2",
  },
  {
    key: "mb16",
    proto: "Modbus",
    name: "機能コード 16 Write Multiple registers",
    does: "続いたレジスタ（1〜123個）に値を書き込みます。",
    side: "write",
    note: "まとめて書き込む機能コードです。",
    source: `${MB} §6.12`,
  },
  {
    key: "uaread",
    proto: "OPC UA",
    name: "Read",
    does: "ノードの属性（値など）を読みます。",
    side: "read",
    note: "ノードの値を読むサービスです。",
    source: "OPC 10000-4 v1.05.07 §5.11.2",
  },
  {
    key: "snmpset",
    proto: "SNMP",
    name: "SetRequest",
    does: "OID で指した変数の値を変えるよう求めます。",
    side: "write",
    note: "受け取った機器は、中身を確かめてから変数の値を変えます。",
    source: "RFC 3416 §4.2.5",
  },
  {
    key: "mb22",
    proto: "Modbus",
    name: "機能コード 22 Mask Write Register",
    does: "保持レジスタ1つの中身を、AND と OR の印（マスク）で書き換えます。",
    side: "write",
    note: "1つのレジスタの中の一部のビットだけを書き換えるための機能コードです。",
    source: `${MB} §6.16`,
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
    key: "uawrite",
    proto: "OPC UA",
    name: "Write",
    does: "ノードの属性に値を書きます。",
    side: "write",
    note: "ノードの値を書き換えるサービスです。",
    source: "OPC 10000-4 v1.05.07 §5.11.4",
  },
  {
    key: "mb05",
    proto: "Modbus",
    name: "機能コード 05 Write Single Coil",
    does: "出力（コイル）1つを ON か OFF にします。",
    side: "write",
    note: "コイルは運転・停止のような1ビットの出力です。",
    source: `${MB} §6.5`,
  },
  {
    key: "uaadd",
    proto: "OPC UA",
    name: "AddNodes",
    does: "相手のアドレス空間に、ノードを足します。",
    side: "write",
    note: "ノード管理のサービスで、相手の中のノードの並びを変えます。",
    source: "OPC 10000-4 v1.05.07 §5.8",
  },
  {
    key: "bacwrite",
    proto: "BACnet",
    name: "WriteProperty",
    does: "オブジェクトのプロパティに値を書きます。",
    side: "write",
    note: "設定温度などのプロパティを書き換えるサービスです。",
    source: "ANSI/ASHRAE Standard 135（節番号は原文で確かめるまで書かない）",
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
  if (last.right) return `そうです。${c.note}`;
  return c.side === "write"
    ? "カードの「何をするか」を読み直しましょう。相手の中身や動きが変わるかで選び直します。"
    : "カードの「何をするか」を読み直しましょう。相手の中身は変わらないかで選び直します。";
}

/** Versions of the 予想: which service the question asks about. */
export interface SortVariant {
  id: string;
  holdout?: boolean;
  card: string;
}

export const SORT_VARIANTS: readonly SortVariant[] = [
  { id: "8-3-a", card: "uacall" },
  { id: "8-3-b", card: "snmpset" },
  { id: "8-3-h", card: "mb22", holdout: true },
];

export const cardOf = (key: string): ServiceCard => {
  const c = SERVICE_CARDS.find((x) => x.key === key);
  if (!c) throw new Error(`sort: no card ${key}`);
  return c;
};

export function sortVars(v: SortVariant): Record<string, string> {
  const c = cardOf(v.card);
  return {
    service: `${c.proto} の ${c.name}`,
    answer: `変えることがあります。${c.proto} の ${c.name}は、${c.does.replace(/。$/, "")}。名前ではなく、相手に何が起きるかで見分けます。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const SORT_WORDS: readonly [string, string][] = [
  ["サービス", "プロトコルが決めている、やりとりの種類です。Modbus では機能コードの番号で呼びます。"],
  ["読む", "相手の値を受け取るだけで、相手の中身は変わりません。"],
  ["書く・相手を動かす", "相手の値・設定を変えたり、相手の機能を動かしたりします。"],
];

/** Shown when every card is sorted (the 用語's word appears here first, L-013). */
export const SORT_DONE =
  "見分けた書き込みサービスは、名前に Read が入っていても、Write が入っていなくても、読み取り専用のゲートウェイでは使いません。";

/**
 * The 触る screen as text for `npm run sheet`: ことば, each card as shown (protocol,
 * name, what it does), and the reply after a right pick under 「選んだあとに出る文」.
 */
export function sortSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SORT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `カードが次の順に1枚ずつ出ます。カードには、プロトコル・名前・何をするか（規格の説明）が書かれています。「${SIDE_NAME.read}」か「${SIDE_NAME.write}」を選びます。違うときは「選び直します。」と返り、同じカードで選び直します。`,
    "",
    ...SERVICE_CARDS.map((c, i) => `${i + 1}. ${c.proto} の ${c.name}: ${c.does}`),
    "",
    "選んだあとに出る文（正しく選んだときだけ出ます）:",
    "",
    ...SERVICE_CARDS.map((c, i) => `${i + 1}. 「そうです。${c.note}」`),
    "",
    `全部終えると: 「${SERVICE_CARDS.length}枚を振り分けました。${SORT_DONE}」`,
  ].join("\n");
}
