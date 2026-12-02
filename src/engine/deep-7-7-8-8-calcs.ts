/**
 * Calculations of units 7-7 (semtags.ts) and 8-8 (opcsec.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use. Scenes are
 * named by key (deep-7-7-8-8-scenes.ts) so a unit's frontmatter stays short.
 */
import { OPC_OFFERED, SEM_SETS } from "./deep-7-7-8-8-scenes";
import {
  connectTo,
  countMode,
  countReadable,
  type Peer,
  peerInList,
  SEC_MODES,
  SEC_POLICIES,
  type SecMode,
  type SecPolicy,
  type TrustSetting,
} from "./opcsec";
import { findByMarkers, findByName, parseMarkers } from "./semtags";

type CalcInput = Record<string, unknown>;

function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string") throw new TypeError(`${key} は文字で書いてください`);
  return v;
}

function oneOf<T extends string>(input: CalcInput, key: string, list: readonly T[]): T {
  const v = input[key];
  if (!(list as readonly unknown[]).includes(v)) throw new TypeError(`${key} は ${list.join("・")}`);
  return v as T;
}

function semSet(input: CalcInput) {
  const k = str(input, "set");
  const s = SEM_SETS[k];
  if (!s) throw new TypeError(`set は ${Object.keys(SEM_SETS).join("・")}`);
  return s;
}

function offered(input: CalcInput) {
  const k = str(input, "offered");
  const s = OPC_OFFERED[k];
  if (!s) throw new TypeError(`offered は ${Object.keys(OPC_OFFERED).join("・")}`);
  return s;
}

export const DEEP_7_7_8_8_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 7-7: points of a scene that carry every marker of `query`. */
  sem_by_markers: (input) => findByMarkers(semSet(input), parseMarkers(str(input, "query"))).length,
  /** 7-7: points of a scene whose name contains `text`. */
  sem_by_name: (input) => findByName(semSet(input), str(input, "text")).length,
  /** 8-8: offered pairs whose value can be read by someone copying packets. */
  opc_readable: (input) => countReadable(offered(input)),
  /** 8-8: offered pairs using one mode. */
  opc_mode_count: (input) => countMode(offered(input), oneOf<SecMode>(input, "mode", SEC_MODES)),
  /** 8-8: whether the client opens the session (connected・refused). */
  opc_connect: (input) =>
    connectTo(
      oneOf<SecPolicy>(input, "policy", SEC_POLICIES),
      oneOf<TrustSetting>(input, "trust", ["list", "any"]),
      peerInList(oneOf<Peer>(input, "peer", ["real", "rogue"])),
    ),
};
