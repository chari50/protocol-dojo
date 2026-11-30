import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ContentError, parseUnit } from "./index";

const sample = readFileSync(new URL("../../content/units/sample.md", import.meta.url), "utf8");

describe("unit content", () => {
  it("the sample unit passes the schema", () => {
    const u = parseUnit("sample.md", sample);
    expect(u.id).toBe("sample");
    expect(u.sections.問い).toContain("見本");
    expect(u.sections.用語).toContain("1語");
  });

  for (const field of ["goal", "can_do", "claim_noun", "claims", "term_id"]) {
    it(`fails without ${field}`, () => {
      const broken = sample.replace(new RegExp(`^${field}:[^\\n]*\\n(  [^\\n]*\\n)*`, "m"), "");
      expect(() => parseUnit("broken.md", broken)).toThrow(ContentError);
    });
  }

  it("fails when a section is missing or out of order", () => {
    const broken = sample.replace("## 触る", "## 確認X");
    expect(() => parseUnit("broken.md", broken)).toThrow(/問い・触る・確認・用語/);
  });

  it("fails without frontmatter", () => {
    expect(() => parseUnit("x.md", "## 問い\n")).toThrow(/frontmatter/);
  });
});
