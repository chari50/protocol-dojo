import type { Flow, Host, PassRule } from "./segment";

/**
 * The scenes of unit 8-5, kept in the engine so the view and the `computed:` checks
 * (theme8-calcs.ts) count the same connections. Hosts keep their assignments from earlier
 * units (GW-1 192.0.2.10 as 1-5's gateway, UPS-1 192.0.2.40, PM-9 192.0.2.39).
 */

export const HOSTS = {
  gw1: { name: "GW-1", zone: "field" },
  ups1: { name: "UPS-1", zone: "field" },
  pm9: { name: "PM-9", zone: "field" },
  pc: { name: "事務のパソコン", zone: "office" },
  api: { name: "クラウドの API", zone: "internet" },
  anyone: { name: "外のだれか", zone: "internet" },
} as const satisfies Record<string, Host>;

export interface LabeledFlow extends Flow {
  label: string;
}

export interface LabeledRule extends PassRule {
  /** As the 予想 figure writes it. */
  label: string;
  /** As the 触る button writes it. */
  short: string;
}

const arrow = (f: Flow, what: string) =>
  f.replyTo !== undefined
    ? `${f.from.name} → ${f.to.name}（${what}）`
    : `${f.from.name} → ${f.to.name} の ${f.port}番${what ? `（${what}）` : ""}`;

function flow(
  id: string,
  from: Host,
  to: Host,
  port: number | null,
  what: string,
  replyTo?: string,
): LabeledFlow {
  const f: Flow = { id, from, to, port, ...(replyTo ? { replyTo } : {}) };
  return { ...f, label: arrow(f, what) };
}

const { gw1, ups1, pm9, pc, api, anyone } = HOSTS;

/** 予想: five connections, named ア〜オ. */
export const PREDICT_FLOWS: readonly LabeledFlow[] = [
  flow("ア", gw1, ups1, 161, ""),
  flow("イ", gw1, api, 443, ""),
  flow("ウ", api, gw1, null, "イの返事", "イ"),
  flow("エ", pc, ups1, 161, ""),
  flow("オ", anyone, gw1, 22, ""),
];

export const PREDICT_RULES = {
  out443: {
    id: "out443",
    from: "GW-1",
    to: "クラウドの API",
    port: 443,
    label: "GW-1 から、クラウドの API の 443番へ",
    short: "GW-1 → API の 443番",
  },
  officeField: {
    id: "officeField",
    from: "office",
    to: "field",
    port: null,
    label: "事務のネットから、設備のネットへ（番号は問わない）",
    short: "事務のネット → 設備のネット",
  },
  net22: {
    id: "net22",
    from: "internet",
    to: "GW-1",
    port: 22,
    label: "インターネットから、GW-1 の 22番へ",
    short: "インターネット → GW-1 の 22番",
  },
} as const satisfies Record<string, LabeledRule>;
export type PredictRuleId = keyof typeof PREDICT_RULES;

/** 触る: seven connections and four rule lines to add or remove. */
export const TOUCH_FLOWS: readonly LabeledFlow[] = [
  flow("t1", gw1, api, 443, "値を送る"),
  flow("t2", api, gw1, null, "送った値への返事", "t1"),
  flow("t3", gw1, pm9, 502, "値を読む"),
  flow("t4", pc, gw1, 22, "保守"),
  flow("t5", anyone, gw1, 22, ""),
  flow("t6", pc, pm9, 502, ""),
  flow("t7", anyone, pm9, 502, ""),
];

export const TOUCH_RULES: readonly LabeledRule[] = [
  PREDICT_RULES.out443,
  {
    id: "pc22",
    from: "事務のパソコン",
    to: "GW-1",
    port: 22,
    label: "事務のパソコンから、GW-1 の 22番へ",
    short: "事務のパソコン → GW-1 の 22番",
  },
  PREDICT_RULES.net22,
  {
    id: "office502",
    from: "office",
    to: "PM-9",
    port: 502,
    label: "事務のネットから、PM-9 の 502番へ",
    short: "事務のネット → PM-9 の 502番",
  },
];
