/**
 * Unit 1-6 「だれが話しかけるか」: five exchanges, sorted by who speaks
 * first (the gateway or the device) and what carries it (TCP or UDP). The port shown
 * after both picks is the number registered at IANA for that protocol; the texts say
 * which side opens the receiving port.
 */

export type Side = "gw" | "device";
export type Carry = "tcp" | "udp";

export interface RoleCard {
  key: "modbus" | "snmpget" | "snmptrap" | "bacnet" | "opcua";
  /** The protocol name shown on the small tile. */
  proto: string;
  /** What happens, as one phrase. */
  scene: string;
  /** The device of the scene (the other side from the gateway). */
  device: string;
  first: Side;
  carry: Carry;
  /** The port, with which side waits on it. */
  port: string;
  /** Said once the speaker is picked right: names the client and the server. */
  roleNote: string;
  /** Said once the carrier is picked right. */
  carryNote: string;
}

export const ROLE_CARDS: readonly RoleCard[] = [
  {
    key: "modbus",
    proto: "Modbus-TCP",
    scene: "Modbus-TCP で電力量計の値を読む",
    device: "電力量計",
    first: "gw",
    carry: "tcp",
    port: "TCP 502（電力量計の側の受け口）",
    roleNote:
      "話しかけるゲートウェイをクライアント、答える電力量計をサーバーと呼びます。シリアルの Modbus では、同じ役を master・slave と呼んできました。",
    carryNote: "TCP は、接続を作り、届いたかを確かめながら送ります。",
  },
  {
    key: "snmpget",
    proto: "SNMP の Get",
    scene: "SNMP の Get で UPS の状態を読む",
    device: "UPS",
    first: "gw",
    carry: "udp",
    port: "UDP 161（UPS の側の受け口）",
    roleNote: "Get では、ゲートウェイが問い合わせて、UPS が答えます。",
    carryNote:
      "UDP は、届いたかを確かめずに送ります。返事が来ないときに Get を送り直すかは、ゲートウェイのアプリが決めます。",
  },
  {
    key: "snmptrap",
    proto: "SNMP の Trap",
    scene: "SNMP の Trap で UPS の停電を知る",
    device: "UPS",
    first: "device",
    carry: "udp",
    port: "UDP 162（ゲートウェイの側の受け口）",
    roleNote: "Trap では、UPS が先に送ります。受け口を開けて待つのは、ゲートウェイの側です。",
    carryNote: "Trap は UDP で送りっぱなしです。途中で消えたときのことは 2-3 で学びます。",
  },
  {
    key: "bacnet",
    proto: "BACnet/IP",
    scene: "BACnet/IP で空調の制御盤の値を読む",
    device: "制御盤",
    first: "gw",
    carry: "udp",
    port: "UDP 47808（ふつうは両方の側がこの番号）",
    roleNote:
      "値を読むときは、ゲートウェイが問い合わせます。BACnet では、機器のほうから知らせる読み方もあり、2-2 で学びます。",
    carryNote: "BACnet/IP は UDP で運びます。",
  },
  {
    key: "opcua",
    proto: "OPC UA",
    scene: "OPC UA で工場の装置の値を読む",
    device: "装置",
    first: "gw",
    carry: "tcp",
    port: "TCP 4840（装置の側の受け口。よく使われる番号）",
    roleNote: "ゲートウェイがクライアント、装置の側がサーバーです。",
    carryNote: "OPC UA は、ふつう TCP で接続を作ってから読みます。",
  },
];

export type CardKey = RoleCard["key"];
export type Phase = "role" | "carry";

export interface RolesProgress {
  /** Cards whose speaker was picked right. */
  roles: CardKey[];
  /** Cards whose carrier was picked right (always after the speaker). */
  carried: CardKey[];
  current: RoleCard | null;
  phase: Phase;
  /** The last pick and whether it was right, for the feedback line. */
  last: { card: RoleCard; phase: Phase; right: boolean } | null;
  done: boolean;
}

const isSide = (x: unknown): x is Side => x === "gw" || x === "device";
const isCarry = (x: unknown): x is Carry => x === "tcp" || x === "udp";

/** Cards in order: the speaker first, then the carrier. Only the card and phase being asked count. */
export function rolesProgress(actions: readonly Record<string, unknown>[]): RolesProgress {
  const roles: CardKey[] = [];
  const carried: CardKey[] = [];
  let last: RolesProgress["last"] = null;
  const at = () => {
    const current = ROLE_CARDS.find((c) => !carried.includes(c.key)) ?? null;
    const phase: Phase = current && roles.includes(current.key) ? "carry" : "role";
    return { current, phase };
  };
  for (const a of actions) {
    const { current, phase } = at();
    if (!current || a.card !== current.key) continue;
    if (a.action === "role" && phase === "role" && isSide(a.pick)) {
      const right = a.pick === current.first;
      if (right) roles.push(current.key);
      last = { card: current, phase, right };
    } else if (a.action === "carry" && phase === "carry" && isCarry(a.pick)) {
      const right = a.pick === current.carry;
      if (right) carried.push(current.key);
      last = { card: current, phase, right };
    }
  }
  const { current, phase } = at();
  return { roles, carried, current, phase, last, done: current === null };
}

/** The feedback line after a pick. */
export function rolesFeedback(last: NonNullable<RolesProgress["last"]>): string {
  const c = last.card;
  if (last.phase === "role") {
    if (last.right) return `そうです。${c.roleNote}`;
    return c.first === "gw"
      ? `${c.device}は、問い合わせが来るまで待っている側です。もう一度選びましょう。`
      : "Trap では、ゲートウェイは問い合わせを送りません。もう一度選びましょう。";
  }
  if (last.right) return `そうです。${c.carryNote}`;
  return `${c.proto}は、ふつう ${c.carry === "tcp" ? "TCP" : "UDP"} で運びます。もう一度選びましょう。`;
}

/** Versions of the 予想: which scene the question asks about. */
export interface RolesVariant {
  id: string;
  holdout?: boolean;
  card: CardKey;
}

export const ROLES_VARIANTS: readonly RolesVariant[] = [
  { id: "1-6-a", card: "modbus" },
  { id: "1-6-b", card: "snmptrap" },
  { id: "1-6-h", card: "opcua", holdout: true },
];

const cardOf = (k: CardKey) => ROLE_CARDS.find((c) => c.key === k) as RoleCard;

export function rolesVars(v: RolesVariant): Record<string, string> {
  const c = cardOf(v.card);
  const right = c.first === "gw" ? "ゲートウェイ" : c.device;
  const wrong = c.first === "gw" ? c.device : "ゲートウェイ";
  return {
    scene: c.scene,
    right,
    wrong,
    answer:
      c.first === "gw"
        ? `${right}です。${c.device}は、問い合わせが来るまで待っていて、来たら答えます。話しかける側をクライアント、答える側をサーバーと呼びます。`
        : `${right}です。Trap は、機器のほうから先に送る知らせです。ゲートウェイは受け口を開けて待っています。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const ROLE_WORDS: readonly [string, string][] = [
  ["クライアント", "先に話しかける（問い合わせる）側です。"],
  ["サーバー", "受け口を開けて待ち、問い合わせに答える側です。"],
  ["TCP", "接続を作り、届いたかを確かめながら送る運び方です。"],
  ["UDP", "届いたかを確かめずに送る運び方です。"],
  ["ポート番号", "1台の中の受け口の番号です。IPアドレスが住所なら、ポート番号は窓口の番号です。"],
];

/** Shown when all five cards are sorted (the 用語's word appears here first, L-013). */
export const ROLES_DONE =
  "届いたかを確かめる TCP と、確かめない UDP。この2つは、IP の上で値を運ぶ運び方です。";

/**
 * The 触る screen as text for `npm run sheet`: ことば, each card's scene and the replies
 * the screen gives (a wrong pick only says to choose again; the right one adds the note).
 */
export function rolesSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...ROLE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "カードは次の順に1枚ずつ出ます。まず「先に話しかけるのは？」（ゲートウェイ／相手の機器）、次に「運び方は？」（TCP／UDP）を選びます。違うときは理由を1文で言い「もう一度選びましょう。」と返り、同じカードで選び直します。合うと、次の文が出ます。",
    "",
    ...ROLE_CARDS.map(
      (c, i) =>
        `${i + 1}. ${c.scene} → 「そうです。${c.roleNote}」「そうです。${c.carryNote}」 受け口: ${c.port}`,
    ),
    "",
    `5枚とも終えると: 「5つのやりとりを振り分けました。${ROLES_DONE}」`,
  ].join("\n");
}
