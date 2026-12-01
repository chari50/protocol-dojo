/**
 * Calculations of units 2-4 and 5-3, registered in CALCS (calcs.ts) so `computed:` and
 * TEST_VECTORS are checked against the same functions the views use (L-270).
 */
import { type CutScene, noticesCut, READ_WAYS, type ReadWay, secondsToNextAsk } from "./compare";
import { clockAt, formatShift, instantOf, placeOnGraph, utcZ } from "./timezone";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number;
function num(input: CalcInput, key: string, optional: true): number | undefined;
function num(input: CalcInput, key: string, optional?: true): number | undefined {
  const v = input[key];
  if (v === undefined && optional) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string" || v === "") throw new TypeError(`${key} は文字列で書いてください`);
  return v;
}

function scene(input: CalcInput): CutScene {
  const way = str(input, "way");
  if (!(READ_WAYS as readonly string[]).includes(way))
    throw new TypeError(`way は ${READ_WAYS.join("・")} のどれかです`);
  const s: CutScene = { way: way as ReadWay, cutAt: num(input, "cut_at"), cutS: num(input, "cut_s") };
  const interval = num(input, "interval", true);
  const first = num(input, "first", true);
  const renew = num(input, "renew", true);
  if (interval !== undefined) s.interval = interval;
  if (first !== undefined) s.first = first;
  if (renew !== undefined) s.renew = renew;
  return s;
}

export const THEME25_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 2-4: seconds from the cut to the gateway's next own request, or なし. */
  cut_next_ask: (input) => secondsToNextAsk(scene(input)) ?? "なし",
  /** 2-4: whether the gateway finds out while the line is cut. */
  cut_noticed: (input) => (noticesCut(scene(input)) ? "気づける" : "気づけない"),
  /** 5-3: HH:MM on a graph shown `display_offset_min` ahead of UTC. */
  tz_clock: (input) =>
    clockAt(
      instantOf(str(input, "ts"), num(input, "assume_offset_min", true)),
      num(input, "display_offset_min"),
    ),
  /** 5-3: how far a written time is from the real read time. */
  tz_shift: (input) => {
    const p = placeOnGraph(str(input, "ts"), instantOf(str(input, "true_ts")), 0);
    return p.kind === "depends" ? "読む側しだい" : formatShift(p.shiftS);
  },
  /** 5-3: the same instant in UTC with Z. */
  tz_utc: (input) => utcZ(instantOf(str(input, "ts"))),
};
