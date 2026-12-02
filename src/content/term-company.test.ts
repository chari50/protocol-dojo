import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "./parse";
import {
  checkTermCompany,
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
