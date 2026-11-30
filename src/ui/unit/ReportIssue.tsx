import { useState } from "preact/hooks";
import type { Unit } from "../../content";
import { checkChoiceIndex, stepItems } from "../../content/concepts";
import type { LearnerEvent } from "../../core/log";
import { Icon } from "../parts/Icon";
import { useEvents } from "../shell/log-context";
import "./concepts.css";

type ReportUnit = Pick<Unit, "id" | "title" | "content_ver" | "sections">;

/**
 * 「この解説に誤りがあると思ったら」 (curriculum 0-3 教える人のための機能): builds a report
 * (unit, content_ver, step, the choices picked, the learner's own words) and copies it to
 * the clipboard. The app never sends it anywhere; the learner passes it to the author.
 */
export function ReportIssue({ unit }: { unit: ReportUnit }) {
  const events = useEvents();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState<"" | "ok" | "select">("");
  const text = reportText(unit, events, note);
  const panelId = `report-${unit.id}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      // No clipboard (an insecure page or a refusal): the learner copies it by hand.
      setCopied("select");
    }
  };
  return (
    <div class="report">
      <button
        type="button"
        class="report-toggle"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="flag" />
        この解説に誤りがあると思ったら
      </button>
      {open && (
        <div class="report-panel" id={panelId}>
          <p class="report-lead">
            報告の文を作ってコピーします。アプリからは送りません。教えてくれる人か作者に、この文を渡してください。
          </p>
          <label class="report-label" for={`${panelId}-note`}>
            気づいたこと
          </label>
          <textarea
            id={`${panelId}-note`}
            class="report-note"
            rows={3}
            value={note}
            onInput={(e) => {
              setNote((e.target as HTMLTextAreaElement).value);
              setCopied("");
            }}
          />
          <label class="report-label" for={`${panelId}-text`}>
            報告の文
          </label>
          <textarea id={`${panelId}-text`} class="report-text" rows={6} readOnly value={text} />
          <button type="button" class="btn" onClick={copy}>
            <Icon name="content_copy" />
            報告の文をコピー
          </button>
          <p class="report-done" aria-live="polite">
            {copied === "ok"
              ? "コピーしました。"
              : copied === "select"
                ? "コピーできませんでした。上の報告の文を選んでコピーしてください。"
                : ""}
          </p>
        </div>
      )}
    </div>
  );
}

/** The report: unit and content_ver, the step, the 確認 choices picked in this attempt, the note. */
export function reportText(unit: ReportUnit, events: readonly LearnerEvent[], note: string): string {
  const items = stepItems(unit.sections.確認);
  let start = 0;
  events.forEach((e, i) => {
    if (e.unit_id === unit.id && e.type === "unit_started") start = i;
  });
  const picked: string[] = [];
  for (const e of events.slice(start)) {
    if (e.unit_id !== unit.id || e.type !== "check_answer") continue;
    const i = checkChoiceIndex(unit, e.payload);
    if (i === null) continue;
    const item = items[i]?.text ?? "";
    const label = `${i + 1}番目「${[...item].slice(0, 24).join("")}${[...item].length > 24 ? "…" : ""}」`;
    if (!picked.includes(label)) picked.push(label);
  }
  return [
    "【プロトコル道場 教材の誤りの報告】",
    `単元: ${unit.id} ${unit.title}（content_ver ${unit.content_ver}）`,
    "ステップ: 確認",
    `選んだ選択肢（上から数えた番号）: ${picked.length ? picked.join("、") : "なし"}`,
    `気づいたこと: ${note.trim() || "（未記入）"}`,
  ].join("\n");
}
