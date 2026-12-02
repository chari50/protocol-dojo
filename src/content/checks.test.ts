import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CalcFn } from "../engine/index";
import {
  abbreviationsIn,
  checkAnswerCues,
  checkTermInAsked,
  checkTermInChoices,
  checkTermInConcepts,
  checkTermSection,
  checkUnit,
  checkUnits,
  commonRun,
  findAddresses,
  isAllowedIpv4,
  reasonCue,
  TERM_IN_CONCEPT_ALLOWED,
  unitOrder,
} from "./checks";
import { parseUnit } from "./parse";

const FIXTURES = new URL("./__fixtures__/", import.meta.url);
const calcs: Record<string, CalcFn> = { double: (i) => Number(i.x) * 2 };

function check(name: string) {
  const source = readFileSync(new URL(`${name}.md`, FIXTURES), "utf8");
  return checkUnit({ path: `${name}.md`, source }, { calcs, seenAbbreviations: new Set() });
}

describe("content checks: fixtures", () => {
  it("the valid fixture has no failures and no warnings", () => {
    expect(check("valid")).toMatchObject({ id: "1-1", failures: [], warnings: [] });
  });

  const failing: [string, RegExp][] = [
    ["fail-missing-source", /claims の 1 件目に source（出典/],
    ["fail-missing-excerpt", /claims の 1 件目に excerpt（根拠/],
    ["fail-missing-goal", /goal（この5分で学ぶこと） がありません/],
    ["fail-missing-can-do", /can_do（到達の目安） がありません/],
    ["fail-missing-claim-noun", /claim_noun（.*） がありません/],
    ["fail-ipv4", /IPv4 アドレス 192\.168\.1\.10 は使えません/],
    ["fail-mac", /MAC アドレス 00:1A:2B:3C:4D:5E は書かないでください/],
    ["fail-computed", /教材の値 43 が計算エンジンの結果 42 と合いません/],
  ];
  for (const [name, message] of failing) {
    it(`${name} fails with the expected message`, () => {
      const r = check(name);
      expect(r.failures.length).toBeGreaterThan(0);
      expect(r.failures.join("\n")).toMatch(message);
    });
  }

  it("a missing required field is reported once, in Japanese (no duplicate schema line)", () => {
    const r = check("fail-missing-goal");
    expect(r.failures).toHaveLength(1);
  });

  const warning: [string, RegExp][] = [
    ["warn-long-question", /問いの1行目が \d+ 字です/],
    ["warn-two-knobs", /つまみ（knobs）が 2 個あります/],
    ["warn-abbreviations", /新しい略語が 3 個あります（OID・MIB・PDU）/],
    ["warn-no-holdout", /holdout: true の版がありません/],
    ["warn-one-variant", /問いの版（variants）が 1 個です/],
    ["warn-unknown-calc", /calc: notyet.*未確認/],
    [
      "warn-answer-cues",
      /確認の答えに「すべて・不要」が入っています[\s\S]*goal に予想の答え「いつも検査に通る」/,
    ],
  ];
  for (const [name, message] of warning) {
    it(`${name} warns but does not fail`, () => {
      const r = check(name);
      expect(r.failures).toEqual([]);
      expect(r.warnings.join("\n")).toMatch(message);
    });
  }

  it("every fixture is covered by a test", () => {
    const names = readdirSync(FIXTURES).map((n) => n.replace(/\.md$/, ""));
    const covered = new Set(["valid", ...failing.map((f) => f[0]), ...warning.map((w) => w[0])]);
    expect(names.filter((n) => !covered.has(n))).toEqual([]);
  });
});

describe("content checks: details", () => {
  it("allows documentation ranges, loopback and subnet masks only", () => {
    for (const ip of ["192.0.2.1", "198.51.100.255", "203.0.113.7", "127.0.0.1", "255.255.255.0", "0.0.0.0"])
      expect(isAllowedIpv4(ip.split(".").map(Number))).toBe(true);
    for (const ip of ["10.0.0.1", "192.168.0.1", "172.16.0.1", "8.8.8.8", "192.0.3.1", "255.255.0.255"])
      expect(isAllowedIpv4(ip.split(".").map(Number))).toBe(false);
  });

  it("does not mistake versions, section numbers or out-of-range numbers for addresses", () => {
    expect(findAddresses("v1.2.3.4 と §4.2.1.3 と 1.2.3.4.5 と 300.1.1.1")).toEqual([]);
    expect(findAddresses("宛先は 10.0.0.5。")).toHaveLength(1);
    expect(findAddresses("00-1a-2b-3c-4d-5e と 001a.2b3c.4d5e")).toHaveLength(2);
    expect(findAddresses("時刻 12:34:56")).toEqual([]);
  });

  it("finds all-caps abbreviations, not words with lower case or URLs", () => {
    expect([...abbreviationsIn("BACnet と OPC UA と IEEE754 と A https://EXAMPLE.ORG/X")]).toEqual([
      "OPC",
      "UA",
      "IEEE754",
    ]);
  });

  it("counts an abbreviation as new only the first time, in course order", () => {
    const unit = (id: string, abbr: string) =>
      readFileSync(new URL("valid.md", FIXTURES), "utf8")
        .replace("id: 1-1", `id: ${id}`)
        .replace("略語は OID だけです。", `略語は ${abbr} です。`);
    const results = checkUnits(
      [
        { path: "b.md", source: unit("1-2", "OID と MIB と PDU") },
        { path: "a.md", source: unit("1-1", "MIB と PDU") },
      ],
      { calcs },
    );
    expect(results.map((r) => r.id)).toEqual(["1-1", "1-2"]);
    expect(results[0]?.warnings.join()).toMatch(/新しい略語が 2 個/);
    expect(results[1]?.warnings).toEqual([]);
  });

  it("orders u0 first and unknown ids last", () => {
    expect(unitOrder("u0")).toBeLessThan(unitOrder("1-1"));
    expect(unitOrder("1-9")).toBeLessThan(unitOrder("2-1"));
    expect(unitOrder("sample")).toBeGreaterThan(unitOrder("8-9"));
  });

  it("reports a calc that throws as a failure", () => {
    const source = readFileSync(new URL("valid.md", FIXTURES), "utf8");
    const r = checkUnit(
      { path: "x.md", source },
      {
        calcs: {
          double: () => {
            throw new Error("x がありません");
          },
        },
        seenAbbreviations: new Set(),
      },
    );
    expect(r.failures.join()).toMatch(/input を受け付けません（x がありません）/);
  });

  it("the repository's units pass with the real engine", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    const files = readdirSync(dir)
      .filter((n) => n.endsWith(".md"))
      .map((n) => ({ path: n, source: readFileSync(new URL(n, dir), "utf8") }));
    expect(checkUnits(files).flatMap((r) => r.failures)).toEqual([]);
  });

  it("the repository's units have no answer cues, and whole answers are real options", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    const units = readdirSync(dir)
      .filter((n) => n.endsWith(".md"))
      .map((n) => parseUnit(n, readFileSync(new URL(n, dir), "utf8")));
    for (const u of units) expect(checkAnswerCues(u), u.id).toEqual([]);
    // Units with a graded 確認 (a "- [x]" item).
    const graded = units.filter((u) => /^\s*- \[x\]/m.test(u.sections.確認));
    const whole = /^\s*- (?:\[x\] )?(誤りはない|この情報では決められない|足りないものがある)\s*$/m;
    const withWhole = graded.filter((u) => whole.test(u.sections.確認));
    expect(withWhole.length * 2).toBeGreaterThanOrEqual(graded.length);
    const wholeIsAnswer = /^\s*- \[x\] (誤りはない|この情報では決められない|足りないものがある)\s*$/m;
    expect(graded.some((u) => wholeIsAnswer.test(u.sections.確認))).toBe(true);
  });
});

describe("content checks: 用語 does not give the answer away", () => {
  const section = (first: string, name = "> 名前: これをワード順と呼びます。") =>
    `${first}\n\n- バイト順\n- [x] ワード順\n- 番地\n\n${name}\n\n> できること: 指摘できます。\n`;

  it("accepts a question and a 名前 field", () => {
    expect(checkTermSection(section("2つのレジスタの並べ方を、何と呼ぶでしょう？"))).toEqual([]);
  });

  it("fails when the first line names the word", () => {
    expect(checkTermSection(section("これをワード順と呼びます。")).join()).toMatch(
      /用語の1行目に答えの「ワード順」が入っています/,
    );
  });

  it("fails without a 名前 field", () => {
    expect(checkTermSection(section("2つのレジスタの並べ方を、何と呼ぶでしょう？", "")).join()).toMatch(
      /「> 名前:」がありません/,
    );
  });

  it("leaves sections without chips alone (u0, the sample)", () => {
    expect(checkTermSection("このアプリでは、この還気温度を運んでいきます。")).toEqual([]);
  });
});

describe("content checks: answer cues", () => {
  const unit = (check: string, goal = "値の取り出し方を確かめます。") => ({
    goal,
    sections: { 問い: "どうなる？\n\n- [x] 機器ごとに違う\n- 決まっている", 触る: "", 確認: check, 用語: "" },
  });

  it("accepts a concrete wrong statement", () => {
    expect(
      checkAnswerCues(unit("- 合っている説明\n- [x] 60秒間隔で読めば、20秒の山も記録できます。")),
    ).toEqual([]);
  });

  it("warns when the answer of 確認 holds an absolute word", () => {
    expect(checkAnswerCues(unit("- [x] 監視は十分です。")).join()).toMatch(/「十分」が入っています/);
  });

  it("does not look at the statements that are not the answer", () => {
    expect(checkAnswerCues(unit("- すべての点を読みます。\n- [x] 誤りはない"))).toEqual([]);
    expect(
      checkAnswerCues(unit("- [x] UDP で送るので、返事が来なくても送り直す方法はありません。")).join(),
    ).toMatch(/「方法はありません」が入っています/);
    expect(checkAnswerCues(unit("- [x] この点は BACnet で読むことができません。")).join()).toMatch(
      /「できません」/,
    );
    // A plain negative is a fact, and the whole answers are not statements.
    expect(checkAnswerCues(unit("- [x] 192.0.2.200 には放送が届きません。"))).toEqual([]);
    expect(checkAnswerCues(unit("- [x] この情報では決められない"))).toEqual([]);
  });

  it("warns when only the wrong statement gives a 「〜ので、」 reason", () => {
    expect(
      reasonCue(
        unit("- 点を決めます。\n- [x] 名前に Read が入っているので、読む目的なら使えます。").sections.確認,
      ),
    ).toMatch(/「〜ので、」と理由を付けた形/);
    // Another option with a reason, or no reason in the answer: no warning.
    expect(
      reasonCue(
        "- 点が多いので、まとめて読みます。\n- [x] 名前に Read が入っているので、読む目的なら使えます。",
      ),
    ).toBeNull();
    expect(reasonCue("- 点が多いので、まとめて読みます。\n- [x] 機能コード 23 で読みます。")).toBeNull();
    expect(reasonCue("- [x] 誤りはない\n- 名前に Read が入っているので、読む目的なら使えます。")).toBeNull();
  });

  it("warns when the goal holds the 予想 answer", () => {
    expect(
      checkAnswerCues(unit("- [x] 誤りはない", "並べ方は機器ごとに違うことを確かめます。")).join(),
    ).toMatch(/goal に予想の答え「機器ごとに違う」/);
  });

  it("warns when the goal and the 予想 answer share 5 characters in a row (0-3 段階0 の10)", () => {
    // 4 characters in a row are fine.
    expect(checkAnswerCues(unit("- [x] 誤りはない", "値が機器ごとの並びかを確かめます。"))).toEqual([]);
    expect(
      checkAnswerCues(unit("- [x] 誤りはない", "並べ方が機器ごとに違いがあるかを確かめます。")).join(),
    ).toMatch(/goal と予想の答えが「機器ごとに違」の 6 文字続けて同じです/);
    expect(checkAnswerCues(unit("- [x] 誤りはない", "機器の値を確かめます。"))).toEqual([]);
  });

  it("commonRun finds the longest shared run and never crosses a {placeholder}", () => {
    expect(commonRun("機器ごとに違う", "並べ方が機器ごとに違いがある")).toBe("機器ごとに違");
    expect(commonRun("{right} です", "{right} です")).toBe(" です");
    expect(commonRun("abc", "xyz")).toBe("");
  });
});

describe("checkTermInChoices (L-238)", () => {
  const term = "0〜9 と A〜F の16文字で数を書く書き方を、何と呼ぶでしょう？\n\n- 10進数\n- [x] 16進数\n";
  it("warns when a 確認 item puts the word next to the 用語 question's definition", () => {
    const check = "- 16進数は、0〜9 と A〜F の16文字で数を書きます。\n- 誤りはない";
    expect(checkTermInChoices(term, check).join()).toMatch(/L-238/);
  });
  it("passes the word alone, or the definition alone", () => {
    expect(checkTermInChoices(term, "- 16進数の 0A は、10進数で 10 です。")).toEqual([]);
    expect(checkTermInChoices(term, "- 0〜9 と A〜F の16文字で数を書きます。")).toEqual([]);
    expect(checkTermInChoices("説明だけ", "- 16進数")).toEqual([]);
  });
  it("finds none in the repository's units", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    for (const n of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const u = parseUnit(n, readFileSync(new URL(n, dir), "utf8"));
      expect(checkTermInChoices(u.sections.用語, u.sections.確認), u.id).toEqual([]);
    }
  });
});

describe("checkTermInAsked (L-187)", () => {
  const term = "2つのレジスタの並べ方を、何と呼ぶでしょう？\n\n- [x] ワード順\n- バイト列\n";
  it("reports when the 確認's question contains the term's word (a failure in checkUnit)", () => {
    expect(checkTermInAsked(term, "> 質問: ワード順が逆のとき、どう直す？").join()).toMatch(/L-187/);
  });
  it("passes when the word is only in the 解説, or there are no chips", () => {
    expect(checkTermInAsked(term, "> 質問: 値が大きすぎる。\n\n> 解説: ワード順が逆です。")).toEqual([]);
    expect(checkTermInAsked("説明だけ", "> 質問: ワード順")).toEqual([]);
  });
});

describe("checkTermInConcepts (L-315)", () => {
  const sections = { 問い: "", 触る: "", 確認: "", 用語: "何と呼ぶ？\n\n- [x] NodeId\n- セッション\n" };
  const concept = (aliases: { en?: string; site: string[]; it?: string }, primer?: string) => ({
    id: "ADDR-X",
    name: "点の指し方",
    short: "名前空間と識別子の組です。",
    needs: [],
    aliases,
    ...(primer ? { primer } : {}),
  });
  const withCheck = { ...sections, 確認: "> 質問: …\n\n- 誤りの説明A\n- [x] 誤りの説明B\n- 誤りはない\n" };
  const leaky = (id: string) => ({ ...concept({ en: "NodeId", site: [] }), id });
  const cc = (choice: number, concepts: string[], step: "check" | "predict" = "check") => ({
    step,
    choice,
    concepts,
  });

  it("fails when a 戻るカード concept carries the term's word in its aliases or primer", () => {
    const unit = { sections: withCheck, requires: [], choice_concepts: [cc(0, ["ADDR-X"])] };
    expect(checkTermInConcepts(unit, [concept({ en: "NodeId", site: [] })], new Map()).join()).toMatch(
      /ADDR-X の aliases\.en/,
    );
    const p = "concept-primers/ADDR-X.md";
    expect(
      checkTermInConcepts(unit, [concept({ site: [] }, p)], new Map([[p, "NodeId で指します"]])).join(),
    ).toMatch(/primer/);
    expect(checkTermInConcepts(unit, [concept({ en: "point addressing", site: [] })], new Map())).toEqual([]);
  });

  it("checks requires: the 「使う言葉」 chips open their 前提カード at the entrance", () => {
    const unit = { sections: withCheck, requires: ["ADDR-X"] };
    expect(checkTermInConcepts(unit, [leaky("ADDR-X")], new Map()).join()).toMatch(/ADDR-X/);
  });

  // Each case below is a path on which BacktrackPanel (offeredConcepts) never shows the card.
  it("skips what the 戻るカード never shows: the answer item, predict choices, past MAX_OFFERED", () => {
    const list = ["ADDR-X", "ADDR-Y", "ADDR-Z"].map(leaky);
    // Item 1 is the answer ([x]): picking it is right, so no 戻るカード opens.
    expect(
      checkTermInConcepts({ sections: withCheck, choice_concepts: [cc(1, ["ADDR-X"])] }, list, new Map()),
    ).toEqual([]);
    // Predict-step choice_concepts feed nothing on screen (backtrackOffer reads check only).
    expect(
      checkTermInConcepts(
        { sections: withCheck, choice_concepts: [cc(0, ["ADDR-X"], "predict")] },
        list,
        new Map(),
      ),
    ).toEqual([]);
    // At most MAX_OFFERED (2) words per wrong pick: the third is never shown.
    const three = checkTermInConcepts(
      { sections: withCheck, choice_concepts: [cc(0, ["ADDR-X", "ADDR-Y", "ADDR-Z"])] },
      list,
      new Map(),
    ).join();
    expect(three).toMatch(/ADDR-Y/);
    expect(three).not.toMatch(/ADDR-Z/);
  });

  it("skips the unit's own teaches/introduces: the 戻るカード leaves them out (they only feed wordStates)", () => {
    const unit = {
      sections: withCheck,
      teaches: ["ADDR-X"],
      introduces: ["ADDR-Y"],
      choice_concepts: [cc(0, ["ADDR-X", "ADDR-Y"])],
    };
    expect(checkTermInConcepts(unit, [leaky("ADDR-X"), leaky("ADDR-Y")], new Map())).toEqual([]);
  });

  it("reads the primer as PrimerCard does: an HTML comment is never shown", () => {
    const p = "concept-primers/ADDR-X.md";
    const unit = { sections: withCheck, requires: ["ADDR-X"] };
    expect(
      checkTermInConcepts(
        unit,
        [concept({ site: [] }, p)],
        new Map([[p, "<!-- NodeId -->\n\n名前空間で指します"]]),
      ),
    ).toEqual([]);
  });

  it("leaves out only the listed pairs of TERM_IN_CONCEPT_ALLOWED", () => {
    expect(TERM_IN_CONCEPT_ALLOWED["1-7"]).toEqual(["NET-IP"]);
    const word = { ...withCheck, 用語: "何と呼ぶ？\n\n- [x] アドレス\n- 表示名\n" };
    const ip = { ...concept({ en: "IP address", site: ["IPアドレス"] }), id: "NET-IP", name: "IPアドレス" };
    expect(checkTermInConcepts({ id: "1-7", sections: word, requires: ["NET-IP"] }, [ip], new Map())).toEqual(
      [],
    );
    expect(
      checkTermInConcepts({ id: "1-8", sections: word, requires: ["NET-IP"] }, [ip], new Map()),
    ).not.toEqual([]);
  });
});

describe("term leaks are failures (L-187・L-315)", () => {
  it("the repository's units and concepts have none", () => {
    const root = new URL("../../content/", import.meta.url);
    const files = readdirSync(new URL("units/", root))
      .filter((n) => n.endsWith(".md"))
      .map((n) => ({ path: n, source: readFileSync(new URL(`units/${n}`, root), "utf8") }));
    const primerNames = readdirSync(new URL("concept-primers/", root)).filter((n) => n.endsWith(".md"));
    const primers = new Set(primerNames.map((n) => `concept-primers/${n}`));
    const primerTexts = new Map(
      [...primers].map((p) => [p, readFileSync(new URL(p, root), "utf8")] as [string, string]),
    );
    const concepts: unknown = JSON.parse(readFileSync(new URL("concepts.json", root), "utf8"));
    const results = checkUnits(files, { concepts, primers, primerTexts });
    const leaks = results.flatMap((r) => [...r.failures, ...r.warnings]).filter((m) => /L-187|L-315/.test(m));
    expect(leaks).toEqual([]);
    // and a leak would block publishing, not only warn
    const bad = files.map((f) =>
      f.path === "1-3.md"
        ? { ...f, source: f.source.replace("> 質問: 機器の資料に、", "> 質問: 16進数の資料に、") }
        : f,
    );
    const r13 = checkUnits(bad, { concepts, primers, primerTexts }).find((r) => r.id === "1-3");
    expect(r13?.failures.join()).toMatch(/L-187/);
  });
});
