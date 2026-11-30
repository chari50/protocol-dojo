/**
 * Unit 1-2 「現場の4つのことば」: device cards matched to the protocol they are most often
 * read with. Field practice, not a rule: a card can also accept a second protocol that is
 * common enough (`alsoOk`), and the texts say 「多い」, never 「必ず」.
 * The メーカー独自の盤 speaks none of the four and is read through the maker's converter.
 */

export type ProtoKey = "bacnet" | "modbus" | "opcua" | "snmp" | "via";

export const PROTOS: Record<ProtoKey, { name: string; by: string; where: string }> = {
  bacnet: {
    name: "BACnet",
    by: "ASHRAE（アメリカの空調の学会）",
    where: "ビルの空調・照明の監視で多い",
  },
  modbus: {
    name: "Modbus",
    by: "Modbus Organization（もとは機器メーカーの Modicon 社）",
    where: "電力量計や工場の機器で多い",
  },
  opcua: {
    name: "OPC UA",
    by: "OPC Foundation（工場の自動化の団体）",
    where: "工場の装置で多い",
  },
  snmp: {
    name: "SNMP",
    by: "IETF（インターネットの決まりを作る団体）",
    where: "UPS やネットワークの機器で多い",
  },
  via: {
    name: "変換器越し",
    by: "メーカーが自社の機器用に用意",
    where: "4つのどれでも、そのままでは読めない盤",
  },
};

export const PROTO_ORDER: readonly ProtoKey[] = ["bacnet", "modbus", "opcua", "snmp", "via"];

export type CardKey = "ahu" | "meter" | "plc" | "ups" | "vendor";

export interface DeviceCard {
  key: CardKey;
  name: string;
  what: string;
  best: ProtoKey;
  alsoOk: readonly ProtoKey[];
}

export const CARDS: readonly DeviceCard[] = [
  {
    key: "ahu",
    name: "空調の制御盤",
    what: "空調機を動かす盤です（1-1 の②）。",
    best: "bacnet",
    alsoOk: [],
  },
  {
    key: "meter",
    name: "電力量計",
    what: "使った電気の量を測る機器です。",
    best: "modbus",
    alsoOk: ["bacnet"],
  },
  {
    key: "plc",
    name: "工場の装置の PLC",
    what: "PLC は、工場の機械を決めた順番どおりに動かす制御装置です。",
    best: "opcua",
    alsoOk: ["modbus"],
  },
  {
    key: "ups",
    name: "UPS",
    what: "UPS は、停電のときに電池から電気を送り続ける装置です。",
    best: "snmp",
    alsoOk: [],
  },
  {
    key: "vendor",
    name: "メーカー独自の盤",
    what: "メーカーが自社だけの話し方で作った盤です。",
    best: "via",
    alsoOk: [],
  },
];

export type Verdict = "best" | "ok" | "no";

export function judge(card: DeviceCard, pick: ProtoKey): Verdict {
  if (pick === card.best) return "best";
  if (card.alsoOk.includes(pick)) return "ok";
  return "no";
}

/** One line of feedback for a pick (shown right after it). */
export function verdictText(card: DeviceCard, pick: ProtoKey): string {
  const p = PROTOS[pick].name;
  const best = PROTOS[card.best].name;
  const v = judge(card, pick);
  if (card.best === "via") {
    return v === "best"
      ? "そうです。この盤は4つのことばを話せないので、メーカーの変換器を通して読みます。"
      : `この盤はメーカー独自の話し方なので、${p} ではそのまま読めません。`;
  }
  if (v === "best") return `そうです。${card.name}は ${best} で読めるものが多いです。`;
  if (v === "ok") return `${p} で読める${card.name}もあります。いちばんよく見るのは ${best} です。`;
  if (pick === "via") return `${card.name}は、ふつうは4つのことばのどれかで読めます。もう一度選びましょう。`;
  return `${card.name}で ${p} は多くありません。もう一度選びましょう。`;
}

export interface MatchProgress {
  /** Cards matched (best or ok), with the pick that matched. */
  matched: Partial<Record<CardKey, ProtoKey>>;
  /** The first card not matched yet, or null when all are. */
  current: DeviceCard | null;
  /** The last pick on the current card (for feedback), if any. */
  last: { card: DeviceCard; pick: ProtoKey } | null;
  done: boolean;
}

const isProto = (v: unknown): v is ProtoKey => typeof v === "string" && Object.hasOwn(PROTOS, v);

export function matchProgress(actions: readonly Record<string, unknown>[]): MatchProgress {
  const matched: Partial<Record<CardKey, ProtoKey>> = {};
  let last: MatchProgress["last"] = null;
  for (const a of actions) {
    if (a.action !== "match" || !isProto(a.pick)) continue;
    const card = CARDS.find((c) => c.key === a.card);
    if (!card || matched[card.key]) continue;
    // Only the card being asked counts (cards are matched in order).
    const current = CARDS.find((c) => !matched[c.key]);
    if (current?.key !== card.key) continue;
    last = { card, pick: a.pick };
    if (judge(card, a.pick) !== "no") matched[card.key] = a.pick;
  }
  const current = CARDS.find((c) => !matched[c.key]) ?? null;
  return { matched, current, last, done: current === null };
}

/** Versions of the 予想: which device the question asks about. */
export interface ProtocolsVariant {
  id: string;
  holdout?: boolean;
  card: CardKey;
  /** Two wrong options, shown around the right one. */
  wrong: readonly [ProtoKey, ProtoKey];
}

export const PROTOCOLS_VARIANTS: readonly ProtocolsVariant[] = [
  { id: "1-2-a", card: "meter", wrong: ["snmp", "opcua"] },
  { id: "1-2-b", card: "ups", wrong: ["bacnet", "modbus"] },
  { id: "1-2-h", card: "ahu", wrong: ["snmp", "opcua"], holdout: true },
];

export function protocolsVars(v: ProtocolsVariant): Record<string, string> {
  const card = CARDS.find((c) => c.key === v.card) as DeviceCard;
  return {
    device: card.name,
    right: PROTOS[card.best].name,
    wrong1: PROTOS[v.wrong[0]].name,
    wrong2: PROTOS[v.wrong[1]].name,
  };
}
