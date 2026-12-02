/**
 * Unit 1-2 「現場の4つのプロトコル」: device cards matched to the protocol they are most often
 * read with. Field practice, not a rule: a card can also accept a second protocol that is
 * common enough (`alsoOk`), and the texts say 「多い」, never 「必ず」.
 * The メーカー独自の盤 speaks none of the four and is read through the maker's converter.
 */

export type ProtoKey = "bacnet" | "modbus" | "opcua" | "snmp" | "via";

/**
 * `by` is the whole 「決めたところ／作ったところ」 phrase (Modbus was made by one company and
 * is now published by an organization). `tile` is the short name on the small device tiles.
 */
export const PROTOS: Record<ProtoKey, { name: string; tile?: string; by: string; where: string }> = {
  bacnet: {
    name: "BACnet",
    by: "決めたところ: ASHRAE（アメリカの空調の学会）",
    where: "ビルの空調・照明の監視で多い",
  },
  modbus: {
    name: "Modbus",
    by: "作ったところ: Modicon 社（1979年）。いまは Modbus Organization が公開",
    where: "電力量計や、工場の装置（PLC）で多い",
  },
  opcua: {
    name: "OPC UA",
    by: "決めたところ: OPC Foundation（工場の自動化の団体）",
    where: "新しい工場の装置や、装置の値をまとめて出すサーバーで多い",
  },
  snmp: {
    name: "SNMP",
    by: "決めたところ: IETF（インターネットの決まりを作る団体）",
    where: "ネットワーク管理カード付きの UPS や、ネットワークの機器で多い",
  },
  via: {
    name: "どれでもない（変換器が要る）",
    tile: "変換器",
    by: "決めたところ: そのメーカー独自（業界の標準ではない）",
    where: "4つのどのプロトコルでも直接は読めない盤。メーカーの変換器で標準のプロトコルに直してから読む",
  },
};

/** The four protocols, then the 「どれでもない」 choice in its own row. */
export const PROTO_KEYS: readonly ProtoKey[] = ["bacnet", "modbus", "opcua", "snmp"];
export const PROTO_ORDER: readonly ProtoKey[] = ["bacnet", "modbus", "opcua", "snmp", "via"];

export type CardKey = "ahu" | "meter" | "plc" | "ups" | "vendor";

export interface DeviceCard {
  key: CardKey;
  name: string;
  what: string;
  best: ProtoKey;
  alsoOk: readonly ProtoKey[];
  /** A short field note added to the feedback once the card is matched. */
  note?: string;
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
    note: "多くは RS-485 の Modbus RTU で、ネットワーク越しに読むには変換器が要ることがあります。",
  },
  {
    key: "plc",
    name: "工場の装置の PLC",
    what: "PLC は、工場の機械を決めた順番どおりに動かす制御装置です。",
    best: "modbus",
    alsoOk: ["opcua"],
    note: "メーカー独自のプロトコルで話す PLC も多くあります。OPC UA は、新しい機種や、値をまとめて出すサーバーで使います。",
  },
  {
    key: "ups",
    name: "UPS",
    what: "UPS は、停電のときに電池から電気を送り続ける装置です。",
    best: "snmp",
    alsoOk: [],
    note: "SNMP で読めるのは、ネットワーク管理カード付きの UPS です。",
  },
  {
    key: "vendor",
    name: "メーカー独自の盤",
    what: "メーカーが自社だけの決まりで作った盤です。",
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
      ? "そうです。この盤は4つのプロトコルのどれも話さないので、メーカーの変換器を通して読みます。"
      : `この盤はメーカー独自の決まりで話すので、${p} では直接読めません。`;
  }
  const note = card.note ?? "";
  if (v === "best") return `そうです。${card.name}は ${best} で読めるものが多いです。${note}`;
  if (v === "ok") return `${p} で読める${card.name}もあります。いちばんよく見るのは ${best} です。${note}`;
  if (pick === "via")
    return `${card.name}は、ふつうは4つのプロトコルのどれかで読めます。もう一度選びましょう。`;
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
