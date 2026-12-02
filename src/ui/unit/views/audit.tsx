import { useEffect, useRef } from "preact/hooks";
import { Icon } from "../../parts/Icon";
import {
  AUDIT_DONE,
  AUDIT_VARIANTS,
  AUDIT_WORDS,
  type AuditVariant,
  auditSheetStage,
  auditSheetTouch,
  auditSim,
  auditVars,
  CHECK_CAPTION,
  CHECK_FACTS,
  lineResult,
  PARTS,
  partSummary,
  predictFacts,
  REF_ROWS,
  RESULT_LABEL,
  refLine,
  refText,
  TOUCH_SCENE,
} from "./audit-variants";
import { type DrillProps, defineDrill } from "./drill/drill";
import "./intro.css";
import "./val.css";
import "./pointrow.css";
import "./theme4.css";
import "./safety.css";
import "./units-8-7.css";
import "./audit-review";

/**
 * Unit 8-7: the learner marks the settings of one part of an AI design (sim_action `mark`),
 * checks the part (`check`) and goes on (`view`); every count comes from src/engine/audit.ts.
 */

type P = DrillProps<AuditVariant>;

/**
 * A figure of rows. With `label` instead of a visible caption (both figures: the 予想 rows start
 * with 資料:・案:, and the 確認 question names PM-4), the figure is one line shorter, so it keeps 24px above the
 * drawer at 320px even where CI's fonts wrap differently (L-403).
 */
function Facts({
  caption,
  label,
  facts,
  testId,
}: {
  caption?: string;
  label?: string;
  facts: readonly string[];
  testId: string;
}) {
  return (
    <figure class="sl-line au-fig" data-testid={testId} aria-label={caption ? undefined : label}>
      {caption && <figcaption class="cap">{caption}</figcaption>}
      <ul class="t4-rows bk-facts">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </figure>
  );
}

function Stage(p: P) {
  const { step, s } = p;
  if (step === 2) return <TouchStage {...p} />;
  return (
    <div class="wo-scene dr-pad sl-scene">
      {step === 1 ? (
        <Facts label="資料と AI の案" facts={predictFacts(s.variant)} testId="au-predict" />
      ) : (
        <Facts label={CHECK_CAPTION} facts={CHECK_FACTS} testId={step === 3 ? "au-check" : "au-term"} />
      )}
    </div>
  );
}

function TouchStage({ s, emit }: P) {
  const sim = auditSim(s.actions);
  const act = (payload: Record<string, unknown>) =>
    emit({ type: "sim_action", variant_id: s.variant.id, payload });
  const k = sim.view;
  const part = PARTS[k];
  const checked = sim.checked[k] ?? false;
  // 「この段を確かめる」「次の段へ」「前の段を見る」 disappear when pressed; the focus goes to the
  // part's heading instead of falling to the page (only after a press, not on the first show).
  const moved = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    heading.current?.focus();
  }, [k, checked]);
  const go = (payload: Record<string, unknown>) => {
    moved.current = true;
    act(payload);
  };
  if (!part) return null;
  return (
    <div class="wo-scene dr-pad sl-scene">
      <figure class="sl-line au-fig" data-testid="au-ref">
        <figcaption class="cap">AHU-5 の資料（Modbus-TCP）</figcaption>
        <ul class="t4-rows bk-facts">
          {REF_ROWS.map((r) => (
            <li key={r.doc}>{refLine(r)}</li>
          ))}
        </ul>
      </figure>
      <section class="au-part" aria-labelledby="au-part-h" data-testid="au-part">
        <h3 id="au-part-h" class="au-h" tabIndex={-1} ref={heading}>
          段{k + 1} / {PARTS.length}: {part.title}
        </h3>
        {checked ? (
          <ol class="au-lines">
            {part.lines.map((l, i) => {
              const r = lineResult(sim, k, i);
              return (
                <li key={l.text} class={`au-res is-${r}`} data-result={r}>
                  <span class="au-badge">
                    <Icon
                      name={
                        r === "caught" || r === "fine"
                          ? "check_circle-fill"
                          : r === "missed"
                            ? "priority_high"
                            : "cancel"
                      }
                    />
                    {RESULT_LABEL[r]}
                  </span>
                  <span class="au-text">{l.text}</span>
                  <span class="au-after">{l.after}</span>
                  {r !== "fine" && <span class="au-ref">{refText(l.ref)}</span>}
                </li>
              );
            })}
          </ol>
        ) : (
          <fieldset class="au-marks">
            <legend>怪しい設定に印を付ける</legend>
            {part.lines.map((l, i) => {
              const on = sim.marks[k]?.has(i) ?? false;
              return (
                <button
                  key={l.text}
                  type="button"
                  class={`au-line${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  onClick={() => act({ action: "mark", part: k, line: i })}
                >
                  <Icon name={on ? "flag-fill" : "edit"} />
                  <span>{l.text}</span>
                </button>
              );
            })}
          </fieldset>
        )}
        {/* Mounted empty before the check, so the live region announces the summary (L-404). */}
        <p class="pr-fb au-fb" aria-live="polite" data-testid="au-fb">
          {checked ? partSummary(sim, k) : ""}
        </p>
        <div class="au-actions">
          {!checked && (
            <button type="button" class="btn solid" onClick={() => go({ action: "check", part: k })}>
              この段を確かめる
            </button>
          )}
          {checked && k < PARTS.length - 1 && (
            <button type="button" class="btn solid" onClick={() => go({ action: "view", part: k + 1 })}>
              次の段へ
            </button>
          )}
          {checked && k > 0 && (
            <button type="button" class="btn" onClick={() => go({ action: "view", part: k - 1 })}>
              前の段を見る
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function Touch({ s }: P) {
  const sim = auditSim(s.actions);
  const n = sim.checked.filter(Boolean).length;
  return (
    <>
      <p class="au-scene">{TOUCH_SCENE}</p>
      <dl class="p1-points qv-words" aria-label="ことば">
        {AUDIT_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>ためすこと</span>
        <span data-testid="task-count">
          {n} / {PARTS.length}
        </span>
      </div>
      <ol class="nc-list" aria-label="ためすこと">
        {PARTS.map((p, i) => {
          const on = sim.checked[i] ?? false;
          return (
            <li key={p.key} class={on ? "ok" : ""} data-task={p.key}>
              <span class="mk">
                <Icon name={on ? "check_circle-fill" : "help"} />
              </span>
              <span>
                <b>{p.label}</b>
                <span class="tx">{on ? p.doneText : "上の画面でためしましょう。"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {sim.done && (
        <p class="pr-done qv-done" data-testid="au-done">
          <Icon name="check_circle-fill" />
          <span>{AUDIT_DONE}</span>
        </p>
      )}
    </>
  );
}

/** 用語と完了: how the product reads and sends a Modbus point, the six things checked. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、points.csv の register_kind
        列から読む機能コード（01〜04）を決め、address 列を0から数えた要求のアドレス、scale
        列を読んだ数に掛ける数として使います（scale の既定は 1）。送る値の timestamp
        は、ゲートウェイが読んだ時刻です。書き込みの処理は持たず、API のトークンは token_env
        に書いた名前の環境変数から受け取ります。AI の設計案は、この製品の列と決まりにも照らして点検します。
      </span>
    </p>
  );
}

defineDrill<AuditVariant>({
  sim: "audit",
  variants: AUDIT_VARIANTS,
  nextPreviewUnit: "8-8",
  vars: auditVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => auditSheetTouch(),
  sheetStage: auditSheetStage,
  touchGate: (s) =>
    auditSim(s.actions).done
      ? { ok: true, hint: `${PARTS.length}つの段を確かめました` }
      : { ok: false, hint: `${PARTS.length}つの段を確かめると次へ進めます` },
});
