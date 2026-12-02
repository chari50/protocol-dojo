import { describe, expect, it } from "vitest";
import { stepItems } from "../../../content/concepts";
import { units } from "../../../content/load";
import { getUnitView } from "../registry";
import "./index";

/**
 * L-151・L-166・L-238: the 触る step comes before the 用語 step, so the word the 用語 step asks
 * for must not be on it. What this test can read, and so counts: the unit's 「## 触る」 text
 * and, when the view has one, its sheetTouch (the 触る screen as text, what `npm run sheet`
 * prints). A view without sheetTouch (NO_SHEET) is NOT checked on screen: only its
 * 「## 触る」 text is counted.
 *
 * KNOWN is a ratchet for the units that were built with the word on 触る before this check
 * existed. Each entry is the number of times the word is counted today, with why. The count
 * may only go down: more fails, and fewer also fails until the entry is lowered (or removed
 * when it reaches 0), so the list keeps telling the truth. A unit not in KNOWN must have 0.
 */
const KNOWN: Readonly<Record<string, { count: number; why: string }>> = {
  "1-1": {
    count: 1,
    why: "触るの文が「ゲートウェイの中の outbox」と地点を呼ぶ。画面（path）にも語あり（sheetTouch 追加時に直す）",
  },
  "1-3": {
    count: 1,
    why: "触るの文が「10進数と16進数の表示」と言う。画面（bits）の表示の見出しも「16進数」（数えていない）。ことばの欄の定義は外した",
  },
  "1-5": { count: 3, why: "触るの文とつまみの見出しが「サブネットの長さ」" },
  "2-3": {
    count: 1,
    why: "触るの文が「状態を Trap で知らせ」と言う。画面（trap）にも語が多い（sheetTouch 追加時に直す）",
  },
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
 * Views with no sheetTouch, by sim: their 触る screen is not read by this test. Each says
 * what is on the screen today; give the view a sheetTouch to bring it under the count (and
 * fix what it then finds).
 */
const NO_SHEET: Readonly<Record<string, string>> = {
  path: "1-1: 地点の名前・区間の役目に「ゲートウェイ」あり（sheetTouch 追加時に直す）",
  protocols: "1-2: 完了の文が「正式にはプロトコルと言います」と名前を付ける（sheetTouch 追加時に直す）",
  bits: "1-3: 表示の見出し・完了の文に「16進数」あり（ことばの欄の定義は外した）",
  address: "1-7: 見出し・まとめに「アドレス」あり（sheetTouch 追加時に直す）",
  payload: "1-8: 語（クラウドへ送るデータの形）は画面にない",
  netcheck: "1-9: カード題「読み取り専用」は「書き込まない設定」に直した",
  polling: "2-1: 語（ポーリング）は画面にない",
  cov: "2-2: 語（変化通知）は画面にない",
  trap: "2-3: 場面・ボタン・完了の文に「Trap」が多い（sheetTouch 追加時に直す）",
  wordorder: "4-4: 読み上げの文に「ワード順」あり（sheetTouch 追加時に直す）",
};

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
    for (const sim of Object.keys(NO_SHEET)) {
      expect(
        units.some((u) => u.sim === sim),
        sim,
      ).toBe(true);
      expect(getUnitView(sim)?.sheetTouch, sim).toBeUndefined();
    }
    for (const u of withTerm)
      if (!getUnitView(u.sim)?.sheetTouch) expect(Object.keys(NO_SHEET), `${u.id} ${u.sim}`).toContain(u.sim);
  });
});
