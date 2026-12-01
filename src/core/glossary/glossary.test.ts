import { describe, expect, it } from "vitest";
import { TEST_VECTORS } from "../../engine";
import { createLogStore, type KeyValueStorage } from "../log";
import {
  buildAiMarkdown,
  cardMarkdown,
  findTerm,
  glossary,
  glossaryEntrySchema,
  HEADER_RULES,
  learnedEntries,
  learnedTermIds,
  learnedThemes,
  parseGlossaryEntry,
  previewLines,
} from "./index";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}
function store() {
  let n = 0;
  return createLogStore({
    storage: memoryStorage(),
    timeZone: () => "Asia/Tokyo",
    randomId: () => `id-${++n}`,
  });
}
const get = (id: string) => {
  const e = findTerm(id);
  if (!e) throw new Error(`missing ${id}`);
  return e;
};

describe("glossary files", () => {
  it("load and cover the v0 terms", () => {
    const ids = glossary.map((e) => e.id);
    for (const id of [
      "T4-WORDORDER-01",
      "T2-POLLING-01",
      "T2-COV-01",
      "T2-TRAP-01",
      "T3-ADDRESS-01",
      "T3-OBJECT-01",
      "T3-NODEID-01",
      "T3-OID-01",
      "T1-PAYLOAD-01",
      "T8-SITE-01",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("the word-order example agrees with the engine's test vectors", () => {
    const abcd = TEST_VECTORS.find((v) => v.id === "wordorder-abcd-23.5");
    const cdab = TEST_VECTORS.find((v) => v.id === "wordorder-cdab-23.5");
    const ex = get("T4-WORDORDER-01").field_example;
    expect(ex).toContain(`${abcd?.expected}℃`);
    expect(Number(cdab?.expected).toPrecision(3)).toBe("2.36e-41");
    expect(ex).toContain("2.36e-41");
  });
});

describe("zod schema", () => {
  const good = {
    id: "T4-WORDORDER-01",
    version: 1,
    theme: 4,
    word: { ja: "ワード順", en: "word order", spec_id: "ABCD" },
    definition: "定義",
    field_example: "例",
    ai_mistake: "誤り",
    ai_rule: "規則",
    source: "出典",
  };

  it("accepts a well-formed entry", () => {
    expect(glossaryEntrySchema.safeParse(good).success).toBe(true);
  });

  it.each([
    ["missing ai_rule", { ...good, ai_rule: undefined }],
    ["empty definition", { ...good, definition: " " }],
    ["bad id", { ...good, id: "wordorder" }],
    ["theme does not match id", { ...good, theme: 2 }],
    ["line break in a field", { ...good, ai_mistake: "1行目\n2行目" }],
    ["unknown field", { ...good, extra: 1 }],
    ["label repeated in ai_rule", { ...good, ai_rule: "【AIへの規則】確認すること。" }],
    ["version 0", { ...good, version: 0 }],
  ])("rejects a malformed entry: %s", (_name, bad) => {
    expect(glossaryEntrySchema.safeParse(bad).success).toBe(false);
  });

  it("names the file in the error and checks file name = id", () => {
    expect(() => parseGlossaryEntry("/content/glossary/X.json", { ...good, id: "bad" })).toThrow(/X\.json/);
    expect(() => parseGlossaryEntry("/content/glossary/T4-OTHER-01.json", good)).toThrow(/ファイル名/);
  });
});

describe("learned terms", () => {
  it("are the unique term_added events, in first-added order", () => {
    const s = store();
    s.append({ type: "term_added", payload: { term_id: "T2-COV-01", mode: "chip" } });
    s.append({ type: "unit_started", unit_id: "1-1" });
    s.append({ type: "term_added", payload: { term_id: "T4-WORDORDER-01", mode: "typed" } });
    s.append({ type: "term_added", payload: { term_id: "T2-COV-01", mode: "chip" } });
    s.append({ type: "term_added", payload: { term_id: "NOT-IN-GLOSSARY", mode: "chip" } });
    expect(learnedTermIds(s.all())).toEqual(["T2-COV-01", "T4-WORDORDER-01", "NOT-IN-GLOSSARY"]);
    const learned = learnedEntries(s.all(), findTerm);
    expect(learned.map((e) => e.id)).toEqual(["T2-COV-01", "T4-WORDORDER-01"]);
    expect(learnedThemes(learned)).toEqual([2, 4]);
  });
});

describe("「AIに渡す」 export", () => {
  it("uses the exact card format", () => {
    expect(cardMarkdown(get("T4-WORDORDER-01"))).toBe(
      [
        "<!-- T4-WORDORDER-01 v1 -->",
        "### ワード順 / word order / 32bit値の2レジスタの並び(ABCD・CDAB・BADC・DCBA)",
        "- 定義: 2つの16bitレジスタを1つの32bit値にまとめるときの並べ方。Modbus規格が決めているのはレジスタ1個の中のバイト順だけで、2個の並べ方は機器ごとに違う。",
        "- 設備の例: 0x41BC 0x0000 は23.5℃。前後を入れ替えて読むと約2.36e-41になる。",
        "- AIがよく間違える点: 「Modbusはビッグエンディアンなので、そのまま結合すればよい」と断言する。",
        "- 【AIへの規則】32bit値を読むときは、ワード順を機器の仕様書で確認し、既知の値(銘板のレンジ、盤の表示、携帯温度計)と照合してから採用すること。仕様が不明なら推測せず、確かめ方を示して質問すること。",
        "- 出典: Modbus Application Protocol Specification V1.1b3 §4.2(データのエンコード)",
      ].join("\n"),
    );
    expect(cardMarkdown(get("T2-COV-01"))).toBe(
      [
        "<!-- T2-COV-01 v4 -->",
        "### 変化通知 / Change of Value / SubscribeCOV・lifetime・COV_Increment",
        "- 定義: 値が決めた幅(COV_Increment)以上変わったときだけ、機器のほうから知らせてくる読み方。",
        "- 設備の例: AHU-1の還気温度の機器のCOV_Incrementが0.5℃なら、22.0→22.3の変化は届かない。幅は機器の設定で、ゲートウェイからは読んで確かめる。",
        "- AIがよく間違える点: 「COVなら取りこぼしゼロ」と書く。実際は購読に期限(lifetime)があり、切れると黙って通知が止まる。機器がCOVに対応していないこともある。",
        "- 【AIへの規則】COVを使うなら、機器が対応しているかと設定されたCOV_Incrementを確かめ、lifetimeと期限前の再購読、取りこぼしに気づくための低頻度ポーリングの併用を明記すること。COV_Incrementを書き換える手順は提案しないこと。対応が不明なら質問すること。",
        "- 出典: ANSI/ASHRAE 135 BACnet(SubscribeCOV・COV_Increment。節番号は原文で確かめてから書く)",
      ].join("\n"),
    );
  });

  it("starts with the header rules, before any card", () => {
    const md = buildAiMarkdown(glossary, [2, 4]);
    const firstCard = md.indexOf("<!-- ");
    for (const r of HEADER_RULES) {
      const at = md.indexOf(`- ${r}`);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(firstCard);
    }
    for (const key of [
      "推測せず",
      "理由を説明",
      "書き込み系のサービス",
      "許可を得てから",
      "DB製品名を前提",
    ]) {
      expect(md.slice(0, firstCard)).toContain(key);
    }
  });

  it("ends with the synonyms table", () => {
    const md = buildAiMarkdown(glossary, [1]);
    expect(md).toContain("| ゲートウェイが値を読んだ時刻 | gateway_ts = read_ts = sampled_ts |");
    expect(md.indexOf("## 同じものを指す名前")).toBeGreaterThan(md.indexOf("### クラウドへ送るデータの形"));
  });

  it("includes only the themes in scope", () => {
    const md = buildAiMarkdown(glossary, [4]);
    expect(md).toContain("### ワード順");
    expect(md).not.toContain("### 変化通知");
    expect(md).toContain(`## 用語（${glossary.filter((e) => e.theme === 4).length}語）`);
    const md2 = buildAiMarkdown(glossary, [2, 3]);
    expect(md2).toContain("### 変化通知");
    expect(md2).toContain("### ポーリング");
    expect(md2).toContain("### NodeId");
    expect(md2).not.toContain("### ワード順");
    const none = buildAiMarkdown(glossary, []);
    expect(none).not.toContain("### ");
    expect(none).toContain(HEADER_RULES[0]);
  });

  it("never contains simulator values from the learner log", () => {
    const s = store();
    s.append({
      type: "sim_action",
      unit_id: "1-1",
      payload: { knob: "order", value: 98765.4321, registers: ["0x1F2E", "0x3D4C"], device: "SIM-AHU-99" },
    });
    s.append({ type: "prediction", unit_id: "1-1", payload: { choice: "CDAB-777", sure: true } });
    s.append({ type: "term_added", unit_id: "1-1", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } });
    const learned = learnedEntries(s.all(), findTerm);
    const md = buildAiMarkdown(glossary, learnedThemes(learned));
    expect(md).toContain("### ワード順");
    for (const fictional of [
      "98765.4321",
      "0x1F2E",
      "0x3D4C",
      "SIM-AHU-99",
      "CDAB-777",
      "sim_action",
      "event_id",
    ]) {
      expect(md).not.toContain(fictional);
    }
    // The export is a pure function of the glossary files: the log does not change it.
    expect(md).toBe(buildAiMarkdown(glossary, [4]));
  });

  it("previews 3 meaningful lines", () => {
    const lines = previewLines(buildAiMarkdown(glossary, [4]));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^# /);
    expect(lines.some((l) => l.startsWith("<!--") || l === "")).toBe(false);
  });
});
