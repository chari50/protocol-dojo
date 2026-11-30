import type { GlossaryEntry } from "./schema";

/**
 * 「AIに渡す」 export: a Markdown memo the learner pastes into an AI chat before
 * asking for gateway code. It is built only from the glossary files (never from
 * the learner log or a simulator's state), so no fictional simulator value can leak in.
 */

export const EXPORT_TITLE = "設備データの用語と規則（プロトコル道場の用語集から）";

/** Rules that always come first, whatever the scope. */
export const HEADER_RULES: readonly string[] = [
  "分からないことは推測せず、質問すること。",
  "コードと一緒に、そう書いた理由を説明すること。",
  "書き込み系のサービス（BACnetのWriteProperty、Modbusの書き込み、SNMPのSET、OPC UAのWriteとメソッド呼び出し）を提案しないこと。",
  "ブロードキャスト（BACnetのWho-Isなど）は、現場の許可を得てから出すこと。",
  "使うDB製品名を前提に書くこと（使うDB: ここに製品名を書く）。製品名が書かれていなければ、推測せず質問すること。",
];

/** Names that mean the same thing in different codebases and specs. */
export const SYNONYMS: readonly { meaning: string; names: readonly string[] }[] = [
  { meaning: "ゲートウェイが値を読んだ時刻", names: ["gateway_ts", "read_ts", "sampled_ts"] },
  { meaning: "機器が値を測った時刻", names: ["source_ts", "device_ts", "SourceTimestamp（OPC UA）"] },
  { meaning: "点の名前", names: ["point_id", "tag", "point_name"] },
  { meaning: "値の単位", names: ["unit", "engineering_unit", "EngineeringUnits（OPC UA）"] },
  { meaning: "値の信頼度", names: ["quality", "status", "StatusCode（OPC UA）"] },
];

/** One card, in the exact format the AI is given. */
export function cardMarkdown(e: GlossaryEntry): string {
  return [
    `<!-- ${e.id} v${e.version} -->`,
    `### ${e.word.ja} / ${e.word.en} / ${e.word.spec_id}`,
    `- 定義: ${e.definition}`,
    `- 設備の例: ${e.field_example}`,
    `- AIがよく間違える点: ${e.ai_mistake}`,
    `- 【AIへの規則】${e.ai_rule}`,
    `- 出典: ${e.source}`,
  ].join("\n");
}

/** Entries whose theme is in scope, ordered by theme then id. */
export function entriesInScope(entries: readonly GlossaryEntry[], themes: Iterable<number>): GlossaryEntry[] {
  const set = new Set(themes);
  return entries
    .filter((e) => set.has(e.theme))
    .sort((a, b) => a.theme - b.theme || a.id.localeCompare(b.id));
}

export function buildAiMarkdown(entries: readonly GlossaryEntry[], themes: Iterable<number>): string {
  const cards = entriesInScope(entries, themes);
  const out = [
    `# ${EXPORT_TITLE}`,
    "",
    "## 【AIへの規則】いつも守ること",
    ...HEADER_RULES.map((r) => `- ${r}`),
    "",
    `## 用語（${cards.length}語）`,
  ];
  for (const c of cards) out.push("", cardMarkdown(c));
  out.push(
    "",
    "## 同じものを指す名前",
    "| 意味 | 名前（どれも同じもの） |",
    "| --- | --- |",
    ...SYNONYMS.map((s) => `| ${s.meaning} | ${s.names.join(" = ")} |`),
    "",
  );
  return out.join("\n");
}

/** The 3 lines shown before sending: non-empty, non-comment lines from the top. */
export function previewLines(markdown: string, n = 3): string[] {
  return markdown
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.startsWith("<!--"))
    .slice(0, n);
}
