import { useMemo, useState } from "preact/hooks";
import { THEMES } from "../../content/schema";
import {
  buildAiMarkdown,
  EXPORT_TITLE,
  entriesInScope,
  type GlossaryEntry,
  previewLines,
} from "../../core/glossary";
import { Icon } from "../parts/Icon";
import { canShare, type SendResult, sendText } from "./send";

const MESSAGES: Record<Exclude<SendResult, "cancelled">, string> = {
  shared: "共有しました",
  copied: "コピーしました",
  failed: "コピーできませんでした。下の「全文を見る」を開いて、文を選んでコピーしてください。",
};

/**
 * The 「AIに渡す」 panel: choose themes (default: themes with a learned term),
 * see 3 lines of what will be sent, then share or copy the Markdown.
 */
export function ExportPanel({
  all,
  defaultThemes,
}: {
  /** Every glossary entry (the scope picks from these). */
  all: readonly GlossaryEntry[];
  /** Themes selected when the panel opens. */
  defaultThemes: readonly number[];
}) {
  const [themes, setThemes] = useState<ReadonlySet<number>>(() => new Set(defaultThemes));
  const [status, setStatus] = useState<SendResult | null>(null);
  const [full, setFull] = useState(false);
  const share = canShare();

  const available = useMemo(() => THEMES.filter((t) => all.some((e) => e.theme === t.no)), [all]);
  const count = entriesInScope(all, themes).length;
  const markdown = useMemo(() => buildAiMarkdown(all, themes), [all, themes]);
  const preview = previewLines(markdown);

  const toggle = (no: number) => {
    const next = new Set(themes);
    if (next.has(no)) next.delete(no);
    else next.add(no);
    setThemes(next);
    setStatus(null);
  };

  const send = async () => {
    const r = await sendText(EXPORT_TITLE, markdown);
    setStatus(r === "cancelled" ? null : r);
    if (r === "failed") setFull(true);
  };

  return (
    <section class="gl-export" aria-labelledby="gl-export-h">
      <h2 id="gl-export-h">AIに渡す範囲</h2>
      <p class="gl-note">最初は、学んだ用語があるテーマだけを選んでいます。</p>
      <div class="gl-chips">
        {available.map((t) => {
          const n = all.filter((e) => e.theme === t.no).length;
          return (
            <button
              key={t.no}
              type="button"
              class="gl-chip"
              aria-pressed={themes.has(t.no)}
              onClick={() => toggle(t.no)}
            >
              {themes.has(t.no) && <Icon name="check" />}
              {t.no} {t.name}
              <span class="gl-chip-n">{n}語</span>
            </button>
          );
        })}
      </div>

      <p class="gl-note">いつも守る規則5つ、用語{count}語、同じものを指す名前の表を書き出します。</p>
      <p class="gl-label">書き出す内容（最初の3行）</p>
      <div class="gl-preview gl-preview-3" data-testid="export-preview">
        {preview.map((l) => (
          <span key={l} class="gl-pl">
            {l}
          </span>
        ))}
      </div>
      <button type="button" class="btn gl-full-toggle" aria-expanded={full} onClick={() => setFull(!full)}>
        {full ? "全文を閉じる" : "全文を見る"}
      </button>
      {full && (
        <pre class="gl-preview gl-preview-full" data-testid="export-full">
          {markdown}
        </pre>
      )}

      <div class="gl-send">
        <button type="button" class="btn solid" disabled={themes.size === 0} onClick={send}>
          <Icon name={share ? "share" : "content_copy"} />
          {share ? "共有する" : "コピーする"}
        </button>
        {themes.size === 0 && <span class="gl-note">テーマを1つ以上選んでください。</span>}
      </div>
      <p class={`gl-status${status === "failed" ? " is-failed" : ""}`} role="status" aria-live="polite">
        {status && status !== "cancelled" ? (
          <>
            {status !== "failed" && <Icon name="check" />}
            {MESSAGES[status]}
          </>
        ) : null}
      </p>
    </section>
  );
}
