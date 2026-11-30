import { z } from "zod";

/**
 * One glossary term = one JSON file in content/glossary/<id>.json (CC0).
 * Every text field is a single line: it becomes one Markdown list item in the
 * 「AIに渡す」 export, so a line break would break the format.
 */
const line = z
  .string()
  .trim()
  .min(1)
  .refine((s) => !/[\r\n]/.test(s), "1行で書いてください（改行は使えません）");

export const glossaryEntrySchema = z
  .object({
    /** Stable id: T<theme>-<NAME>-<nn>, e.g. "T4-WORDORDER-01". Never reuse or rename. */
    id: z.string().regex(/^T[1-8]-[A-Z0-9]+-\d{2}$/, "id は T4-WORDORDER-01 の形にしてください"),
    /** Bump when the meaning of the card changes (shown in the export comment). */
    version: z.number().int().min(1),
    /** Theme number 1–8 (see THEMES in src/content/schema.ts). Must match the id prefix. */
    theme: z.number().int().min(1).max(8),
    word: z.object({
      ja: line,
      en: line,
      /** The formal name(s) used in the spec, e.g. "SubscribeCOV・lifetime・COV_Increment". */
      spec_id: line,
    }),
    definition: line,
    field_example: line,
    /** 「AIがよく間違える点」 */
    ai_mistake: line,
    /** 【AIへの規則】 (without the label), including how to verify. */
    ai_rule: line.refine(
      (s) => !s.startsWith("【AIへの規則】"),
      "見出し【AIへの規則】は書かずに本文だけ書いてください",
    ),
    /** Spec name plus section number. */
    source: line,
  })
  .strict()
  .refine((e) => e.id.startsWith(`T${e.theme}-`), {
    message: "id の先頭の T<番号> と theme が合っていません",
    path: ["theme"],
  });

export type GlossaryEntry = z.infer<typeof glossaryEntrySchema>;

/** Parse one glossary file. Throws with the file path in the message. */
export function parseGlossaryEntry(path: string, data: unknown): GlossaryEntry {
  const r = glossaryEntrySchema.safeParse(data);
  if (!r.success) {
    const issues = r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new Error(`${path}: ${issues}`);
  }
  const file = path
    .split("/")
    .pop()
    ?.replace(/\.json$/, "");
  if (file && file !== r.data.id) throw new Error(`${path}: ファイル名と id (${r.data.id}) が合っていません`);
  return r.data;
}
