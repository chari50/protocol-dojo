import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getUnitView } from "../ui/unit/registry";
import { fill } from "../ui/unit/views/wordorder-content";
import "../ui/unit/views/index";
import { parseUnit } from "./parse";
import {
  checkTermCompany,
  inSameList,
  loneTermSentences,
  sentencesOf,
  TERM_COMPANY_KNOWN,
  termWords,
} from "./term-company";

const dir = new URL("../../content/units/", import.meta.url);
const units = readdirSync(dir)
  .filter((f) => /^\d+-\d+\.md$/.test(f))
  .map((f) => parseUnit(f, readFileSync(new URL(f, dir), "utf8")));

const TERM =
  "問いの文、何と呼ぶでしょう？\n\n- SI 単位\n- [x] 工学単位\n- 基本単位\n\n> 名前: これを工学単位と呼びます。";

describe("the 用語 answer before the 用語 step (L-358)", () => {
  it("reads the answer and its distractors", () => {
    expect(termWords(TERM)).toEqual({ word: "工学単位", distractors: ["SI 単位", "基本単位"] });
  });

  it("splits sections into the sentences the screen shows", () => {
    expect(sentencesOf("> 解説: 一つ目です。==二つ目==です。\n\n- [x] 選択肢です。")).toEqual([
      "一つ目です。",
      "二つ目です。",
      "選択肢です。",
    ]);
  });

  it("passes the word only in a sentence with a distractor", () => {
    const lone = { 用語: TERM, 確認: "> 解説: unit の工学単位を書き換えても直りません。" };
    const ok = { 用語: TERM, 確認: "> 解説: 資料には SI 単位・基本単位・工学単位のような言葉が出てきます。" };
    expect(loneTermSentences(lone).sentences).toHaveLength(1);
    expect(loneTermSentences(ok).sentences).toEqual([]);
    expect(checkTermCompany("9-9", lone).failures).toHaveLength(1);
    expect(checkTermCompany("9-9", ok).failures).toEqual([]);
  });

  it("passes the word only inside a 「・」 list with a distractor, not in another role (#51)", () => {
    const ds = ["瞬時値", "定格値"];
    expect(inSameList("資料で、瞬時値・積算値・定格値のどの欄に載った点かを確かめます。", "積算値", ds)).toBe(
      true,
    );
    expect(inSameList("定格値・最大値・積算値の欄です。", "積算値", ds)).toBe(true);
    // The old 4-8 sentence: both words are there, but in different roles, so the term is given away.
    const old48 = "瞬時値は差を取りませんが、電力量計の積算値も、差を取るときは同じことに気をつけます。";
    expect(inSameList(old48, "積算値", ds)).toBe(false);
    const term = "何と呼ぶでしょう？\n\n- 瞬時値\n- [x] 積算値\n- 定格値";
    expect(checkTermCompany("9-9", { 用語: term, 確認: `> 解説: ${old48}` }).failures).toHaveLength(1);
    expect(inSameList("10進数と16進数の表示が変わります。", "16進数", ["10進数"])).toBe(false);
  });

  it("checks the text the view fills in too ({answer} and other vars), first version", () => {
    for (const u of units) {
      const vars = getUnitView(u.sim)?.vars?.(u, []);
      if (!vars) continue;
      const filled = Object.fromEntries(
        Object.entries(u.sections).map(([k, v]) => [k, k === "用語" ? v : fill(v ?? "", vars)]),
      );
      const r = checkTermCompany(u.id, filled);
      if (!(u.id in TERM_COMPANY_KNOWN)) expect(r.failures, u.id).toEqual([]);
    }
  });

  it("fails every unit not in the known list, and the list has no stale entry (a ratchet)", () => {
    for (const u of units) {
      const r = checkTermCompany(u.id, u.sections);
      if (u.id in TERM_COMPANY_KNOWN)
        expect(r.warnings.length, `${u.id} は直ったので一覧から外す`).toBeGreaterThan(0);
      else expect(r.failures, u.id).toEqual([]);
    }
    for (const id of Object.keys(TERM_COMPANY_KNOWN)) expect(units.map((u) => u.id)).toContain(id);
  });

  it("keeps 4-7 and 4-8 off the list", () => {
    expect(TERM_COMPANY_KNOWN["4-7"]).toBeUndefined();
    expect(TERM_COMPANY_KNOWN["4-8"]).toBeUndefined();
  });
});
