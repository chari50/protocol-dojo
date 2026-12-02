import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "./parse";
import {
  questionSheet,
  SHEET_AFTER_TERM_NOTE,
  SHEET_ORDER_NOTE,
  SHEET_REVEAL_NOTE,
  SHEET_REVIEW_NOTE,
  SHEET_USES_NOTE,
  sheetSection,
} from "./sheet";

const unit = {
  id: "9-9",
  title: "検査用",
  sections: {
    問い: "{value}℃ は？\n\n- 決まっている\n- [x] 機器ごとに違う\n\n> 答え: 機器ごとに違います。",
    触る: "<!-- 書き手へのメモ -->\n値は {value}℃、{unknown} はそのままです。",
    確認: "誤っている説明はどれでしょう？\n\n> 質問: 読みたい\n\n- 合っている\n- [x] 誤っている\n- 誤りはない\n\n> 正しい指示: ==直す==\n\n> 解説: 理由です。",
    用語: "何と呼ぶ？\n\n- [x] ワード順\n- 番地\n\n> 名前: これをワード順と呼びます。\n\n> できること: 指摘できます。\n\n> 明日の問い: 次は？",
  },
};

describe("question sheet", () => {
  const sheet = questionSheet(unit, { value: "23.5" });

  it("removes the answer marks and the answer fields", () => {
    expect(sheet).not.toMatch(/\[x\]/);
    for (const f of ["答え", "正しい指示", "解説", "名前", "できること"])
      expect(sheet).not.toContain(`> ${f}`);
    expect(sheet).toContain("- 機器ごとに違う");
    expect(sheet).toContain("> 質問: 読みたい");
    expect(sheet).toContain("> 明日の問い: 次は？");
  });

  it("adds the texts shown after a pick, before the 用語 question, at the end of their section (L-316)", () => {
    const predict = sheet.slice(sheet.indexOf("## 問い"), sheet.indexOf("## 触る"));
    expect(predict).toContain(`- 機器ごとに違う\n\n${SHEET_REVEAL_NOTE}\n\n- 答え: 機器ごとに違います。`);
    const check = sheet.slice(sheet.indexOf("## 確認"), sheet.indexOf("## 用語"));
    expect(check).toContain(`${SHEET_REVEAL_NOTE}\n\n- 正しい指示: ==直す==\n- 解説: 理由です。`);
    const term = sheet.slice(sheet.indexOf("## 用語"));
    expect(term).not.toContain(SHEET_REVEAL_NOTE);
    expect(term).not.toContain("これをワード順と呼びます");
  });

  it("fills placeholders with the given values and leaves unknown ones", () => {
    expect(sheet).toContain("23.5℃ は？");
    expect(sheet).toContain("{unknown}");
    expect(sheet).not.toContain("書き手へのメモ");
  });

  it("keeps the four headings for a unit with questions, and none without", () => {
    expect(sheet.match(/^## /gm)).toHaveLength(4);
    const plain = { ...unit, sections: { 問い: "a", 触る: "- b: c", 確認: "", 用語: "d" } };
    expect(questionSheet(plain)).toBe("# 9-9 検査用\n\na\n\n- b: c\n\nd\n");
  });

  it("asks to read the sections in order, and adds the touch screen's text to 触る", () => {
    expect(sheet.indexOf(SHEET_ORDER_NOTE)).toBeLessThan(sheet.indexOf("## 問い"));
    const withTouch = questionSheet(unit, { value: "23.5" }, "画面の文:\n\n- 箱: 値の入れ物");
    const touch = withTouch.slice(withTouch.indexOf("## 触る"), withTouch.indexOf("## 確認"));
    expect(touch).toContain("{unknown} はそのままです。\n\n画面の文:\n\n- 箱: 値の入れ物");
    const plain = { ...unit, sections: { 問い: "a", 触る: "", 確認: "", 用語: "d" } };
    expect(questionSheet(plain)).not.toContain(SHEET_ORDER_NOTE);
  });

  it("puts the 予想 and 確認 stage figures at the top of their sections", () => {
    const s = questionSheet(unit, { value: "23.5" }, "", {
      predict: "画面の図: 制御盤・1回 0.2秒",
      check: "画面の図: 読む 4枚",
    });
    const predict = s.slice(s.indexOf("## 問い"), s.indexOf("## 触る"));
    expect(predict).toContain("## 問い\n\n画面の図: 制御盤・1回 0.2秒\n\n23.5℃ は？");
    const check = s.slice(s.indexOf("## 確認"), s.indexOf("## 用語"));
    expect(check).toContain("## 確認\n\n画面の図: 読む 4枚\n\n誤っている説明");
    expect(questionSheet(unit, { value: "23.5" }, "", {})).toBe(sheet);
  });

  it("puts the card shown after the term at the end of the 用語 section", () => {
    const s = questionSheet(unit, { value: "23.5" }, "", {}, ["製品は uncertain で送ります。"]);
    // As on the screen: the card comes before 明日の問い.
    expect(s).toContain(
      `${SHEET_AFTER_TERM_NOTE}\n\n- 製品は uncertain で送ります。\n\n> 明日の問い: 次は？`,
    );
    expect(s.indexOf("## 用語")).toBeLessThan(s.indexOf(SHEET_AFTER_TERM_NOTE));
    // Without 明日の問い, the card goes at the end of the section.
    const noTomorrow = {
      ...unit,
      sections: { ...unit.sections, 用語: unit.sections.用語.replace("\n\n> 明日の問い: 次は？", "") },
    };
    expect(
      questionSheet(noTomorrow, { value: "23.5" }, "", {}, ["製品"])
        .trimEnd()
        .endsWith(`${SHEET_AFTER_TERM_NOTE}\n\n- 製品`),
    ).toBe(true);
    expect(questionSheet(unit, { value: "23.5" }, "", {}, [])).toBe(sheet);
  });

  it("names the opened review cards of a unit with no term question, and lists the 使う言葉", () => {
    const review = {
      ...unit,
      sections: {
        ...unit.sections,
        用語: "見直しましょう。\n\n> 見直す語: 表（3-2）・倍率（4-2）\n\n> できること: 指摘できます。\n\n> 明日の問い: 次は？",
      },
    };
    const s = questionSheet(review, { value: "23.5" }, "", {}, ["表（3-2）: 機能コード: 番号"]);
    expect(s).toContain(`${SHEET_REVIEW_NOTE}\n\n- 表（3-2）: 機能コード: 番号\n\n> 明日の問い: 次は？`);
    expect(s).not.toContain(SHEET_AFTER_TERM_NOTE);
    const withUses = questionSheet(unit, { value: "23.5" }, "", {}, [], ["倍率（1-4）: 掛ける数"]);
    expect(withUses).toContain(
      `${SHEET_ORDER_NOTE}\n\n${SHEET_USES_NOTE}\n\n- 倍率（1-4）: 掛ける数\n\n## 問い`,
    );
    expect(questionSheet(unit, { value: "23.5" }, "", {}, [], [])).toBe(sheet);
  });

  it("no repository unit leaks an answer field", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    for (const n of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const u = parseUnit(n, readFileSync(new URL(n, dir), "utf8"));
      const text = Object.values(u.sections)
        .map((s) => sheetSection(s))
        .join("\n");
      expect(text, u.id).not.toMatch(/\[x\]|^> ?(答え|正しい指示|解説|名前|できること)[:：]/m);
    }
  });
});
