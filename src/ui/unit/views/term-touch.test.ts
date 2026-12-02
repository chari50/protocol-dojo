import { describe, expect, it } from "vitest";
import { stepItems } from "../../../content/concepts";
import { units } from "../../../content/load";
import { getUnitView } from "../registry";
import "./index";

/**
 * L-151・L-166・L-238: the 触る step comes before the 用語 step, so the word the 用語 step asks
 * for must not be on it — neither in the unit's 「## 触る」 text nor on the 触る screen (the
 * view's sheetTouch, the same text `npm run sheet` prints). Every unit is checked.
 *
 * KNOWN is a ratchet for the units that were built with the word on 触る before this check
 * existed. Each entry is the number of times the word appears today, with why. The count may
 * only go down: more fails, and fewer also fails until the entry is lowered (or removed when it
 * reaches 0), so the list keeps telling the truth. A unit not in KNOWN must have 0.
 */
const KNOWN: Readonly<Record<string, { count: number; why: string }>> = {
  "1-1": { count: 1, why: "触るの文が「ゲートウェイの中の outbox」と地点を呼ぶ" },
  "1-3": { count: 1, why: "触るの文が「10進数と16進数の表示」と言う" },
  "1-5": { count: 3, why: "触るの文とつまみの見出しが「サブネットの長さ」" },
  "2-3": { count: 1, why: "触るの文が「状態を Trap で知らせ」と言う" },
  "3-1": { count: 1, why: "触るの文が「設計図書のポイントリスト」と言う" },
  "3-2": { count: 30, why: "機能コードを番号つきで選ぶ作り（単元の作り直しが要る）" },
  "3-3": { count: 11, why: "ことばの欄が「要求のアドレス」を定義し、入力欄の名前も同じ" },
  "3-4": { count: 8, why: "操作のつまみと要求の行が「ユニットID」を使う" },
  "4-1": { count: 2, why: "正解の文と完了の文が「工学値」を使う（題名にもある）" },
  "4-2": { count: 18, why: "倍率のボタンを押す作り（4-2 は 1-4 の倍率を深める単元）" },
  "4-3": { count: 4, why: "場面の文が「BACnet の多状態値」を使う" },
  "5-1": { count: 2, why: "ことばの欄が「品質（quality）」を定義し、完了の文も使う" },
  "5-5": { count: 1, why: "場面1の正解の文が「切り分けられました」と言う" },
  "6-2": { count: 7, why: "画面の数のラベルが「outbox」" },
  "8-1": { count: 1, why: "完了の文が「影響範囲を管理者と確かめます」と言う" },
  "8-2": { count: 5, why: "選択肢と正解の文が「環境変数」を使う" },
  "8-3": { count: 1, why: "完了の文が「書き込みサービスとも呼びます」と名前を付ける" },
};

/**
 * Views with no sheetTouch: their 触る screen cannot be read as text, so only the unit's
 * 「## 触る」 text is checked. Give them a sheetTouch to bring them under the check.
 */
const NO_SHEET = [
  "path",
  "protocols",
  "bits",
  "address",
  "payload",
  "netcheck",
  "polling",
  "cov",
  "trap",
  "wordorder",
];

const word = (u: (typeof units)[number]) => stepItems(u.sections.用語 ?? "").find((x) => x.marked)?.text;
const count = (text: string, w: string) => text.split(w).length - 1;

export function touchCount(u: (typeof units)[number]): number {
  const w = word(u);
  if (!w) return 0;
  const sheet = getUnitView(u.sim)?.sheetTouch?.(u, []) ?? "";
  return count(u.sections.触る ?? "", w) + count(sheet, w);
}

describe("the 用語 word is not on 触る (L-151・L-166・L-238)", () => {
  const withTerm = units.filter((u) => word(u));

  it.each(withTerm.map((u) => [u.id, u] as const))("%s", (_id, u) => {
    const known = KNOWN[u.id];
    const n = touchCount(u);
    if (!known) {
      expect(n, `「${word(u)}」が触るに出ています。触るから外してください`).toBe(0);
      return;
    }
    expect(n, `「${word(u)}」が触るで増えました（既知 ${known.count}）`).toBeLessThanOrEqual(known.count);
    expect(n, `減りました。KNOWN の ${u.id} を ${n} にしてください（0 なら消す）`).toBe(known.count);
  });

  it("lists only real units, and NO_SHEET only views without sheetTouch", () => {
    for (const id of Object.keys(KNOWN))
      expect(
        units.some((u) => u.id === id),
        id,
      ).toBe(true);
    for (const sim of NO_SHEET) {
      expect(
        units.some((u) => u.sim === sim),
        sim,
      ).toBe(true);
      expect(getUnitView(sim)?.sheetTouch, sim).toBeUndefined();
    }
    for (const u of withTerm)
      if (!getUnitView(u.sim)?.sheetTouch) expect(NO_SHEET, `${u.id} ${u.sim}`).toContain(u.sim);
  });
});
