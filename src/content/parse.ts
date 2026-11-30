import { parse as parseYaml } from "yaml";
import { SECTION_TITLES, type SectionTitle, type Unit, unitFrontmatterSchema } from "./schema";

export class ContentError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(`${path}: ${message}`);
    this.name = "ContentError";
  }
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

/** Parse and validate one unit Markdown file. Throws ContentError with every problem found. */
export function parseUnit(path: string, source: string): Unit {
  const m = FRONTMATTER.exec(source);
  if (!m) throw new ContentError(path, "frontmatter（--- で囲んだ先頭の部分）がありません");
  let data: unknown;
  try {
    data = parseYaml(m[1] ?? "");
  } catch (e) {
    throw new ContentError(path, `frontmatter の YAML を読めません: ${(e as Error).message}`);
  }
  const fm = unitFrontmatterSchema.safeParse(data);
  const problems: string[] = [];
  if (!fm.success) {
    for (const issue of fm.error.issues)
      problems.push(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }

  const body = m[2] ?? "";
  const headings = [...body.matchAll(/^## (.+)$/gm)].map((h) => ({
    title: h[1]?.trim() ?? "",
    at: h.index ?? 0,
  }));
  const titles = headings.map((h) => h.title);
  if (titles.join("|") !== SECTION_TITLES.join("|")) {
    problems.push(
      `本文の節は「${SECTION_TITLES.join("・")}」の順の4つにしてください（いま: ${titles.join("・") || "なし"}）`,
    );
  }
  if (problems.length || !fm.success) throw new ContentError(path, problems.join("\n"));

  const sections = {} as Record<SectionTitle, string>;
  headings.forEach((h, i) => {
    const start = body.indexOf("\n", h.at) + 1;
    const end = headings[i + 1]?.at ?? body.length;
    sections[h.title as SectionTitle] = body.slice(start, end).trim();
  });
  return { ...fm.data, sections, path };
}
