import { useState } from "preact/hooks";
import { findTerm, type GlossaryEntry, learnedEntries } from "../../core/glossary";
import { completedIds } from "../../core/progress/next-step";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { SAMPLE_QUESTION, sampleFor } from "./sample-output";

type Mode = "choose" | "own" | "sample";
export type CheckSource = "own" | "sample" | "none";

/**
 * 自分のAI出力の点検. The learner pastes an answer they got from an AI and checks it
 * against the mistakes AIs often make with the terms they have learned. The pasted
 * text stays in this component's state only: it is never stored, logged or sent, and
 * it is cleared when the check is done. Without an answer of their own, they practise
 * on a prepared longer answer (sample-output.ts).
 */
export function AiCheck({ onDone }: { onDone: (source: CheckSource) => void }) {
  const events = useEvents();
  const terms = learnedEntries(events, findTerm);
  const [mode, setMode] = useState<Mode>("choose");

  if (mode === "own") return <OwnCheck terms={terms} onDone={() => onDone("own")} />;
  if (mode === "sample") return <SampleCheck onDone={() => onDone("sample")} />;
  return (
    <div class="rf-choose">
      <p class="rv-lead">
        AIに質問して返ってきた回答を、覚えた用語で点検します。手もとに回答がなければ、用意した長めの回答で練習できます。
      </p>
      <p class="rf-private">
        <Icon name="lock" />
        <span>貼りつけた文章は、この端末の外に送りません。保存もしません。</span>
      </p>
      <div class="rf-stack">
        {terms.length ? (
          <button class="btn solid" type="button" onClick={() => setMode("own")}>
            <Icon name="content_paste" />
            自分のAIの回答を点検する
          </button>
        ) : null}
        <button class={`btn${terms.length ? "" : " solid"}`} type="button" onClick={() => setMode("sample")}>
          <Icon name="smart_toy" />
          用意した回答で練習する
        </button>
        <button class="btn rf-quiet" type="button" onClick={() => onDone("none")}>
          <Icon name="skip_next" />
          今回はとばす
        </button>
      </div>
    </div>
  );
}

function OwnCheck({ terms, onDone }: { terms: readonly GlossaryEntry[]; onDone: () => void }) {
  const log = useLog();
  const [text, setText] = useState("");
  const [flagged, setFlagged] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const toggle = (id: string) => setFlagged((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  const finish = () => {
    // Only which mistakes were found is recorded, never the text.
    log.append({ type: "ai_check", payload: { source: "own", ids: flagged } });
    setText("");
    setFinished(true);
  };

  if (finished) {
    const found = terms.filter((t) => flagged.includes(t.id));
    return (
      <div class="rf-result" aria-live="polite">
        <p class="rf-private">
          <Icon name="lock" />
          <span>貼りつけた文章は消しました。</span>
        </p>
        {found.length ? (
          <>
            <p>見つけた誤りは、次の指示を添えて、AIに直してもらいましょう。</p>
            <ul class="rf-rules">
              {found.map((t) => (
                <li key={t.id}>
                  <b>{t.word.ja}</b>
                  <span>{t.ai_rule}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>今回は、印を付けた誤りはありませんでした。誤りがない回答もあります。</p>
        )}
        <div class="rv-pair one">
          <button class="btn solid" type="button" onClick={onDone}>
            次へ
            <Icon name="arrow_forward" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="rf-own">
      <label class="rf-label" for="rf-paste">
        AIの回答を貼りつけます
      </label>
      <textarea
        id="rf-paste"
        class="rf-paste"
        rows={7}
        value={text}
        spellcheck={false}
        autocomplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        data-gramm="false"
        placeholder="ここに貼りつけます"
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
      />
      <p class="rf-private">
        <Icon name="lock" />
        <span>この文章は、この画面の中だけで使います。送信も保存もしません。</span>
      </p>
      <fieldset class="rf-checks">
        <legend>AIがよく間違える点です。回答に当てはまるものに印を付けます</legend>
        {terms.map((t) => (
          <label key={t.id} class="rf-check">
            <input type="checkbox" checked={flagged.includes(t.id)} onChange={() => toggle(t.id)} />
            <span>
              <b>{t.word.ja}</b>
              {t.ai_mistake}
            </span>
          </label>
        ))}
      </fieldset>
      <div class="rv-pair one">
        <button class="btn solid" type="button" disabled={!text.trim()} onClick={finish}>
          点検を終える
        </button>
      </div>
    </div>
  );
}

function SampleCheck({ onDone }: { onDone: () => void }) {
  const log = useLog();
  const events = useEvents();
  const [list] = useState(() => sampleFor(completedIds(events)));
  const [picked, setPicked] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const finish = () => {
    log.append({ type: "ai_check", payload: { source: "sample", ids: picked } });
    setFinished(true);
  };

  return (
    <div class="rf-sample">
      <p class="rv-asked">
        <Icon name="smart_toy" />
        <span>
          AIへの質問：<b>{SAMPLE_QUESTION}</b>
        </span>
      </p>
      <p class="rf-label" id="rf-sample-h">
        {finished ? "点検の結果です" : "AIの回答です。誤っている説明を、すべて選んでください"}
      </p>
      <ol class="rf-claims" aria-labelledby="rf-sample-h">
        {list.map((s) => {
          const on = picked.includes(s.id);
          const verdict = !finished
            ? null
            : s.wrong
              ? on
                ? { icon: "check_circle-fill" as const, text: "見抜きました", tone: "ok" }
                : { icon: "priority_high" as const, text: "誤っている説明です", tone: "ng" }
              : on
                ? { icon: "info" as const, text: "これは正しい説明です", tone: "ng" }
                : null;
          return (
            <li key={s.id} class={finished && s.wrong ? "is-wrong" : ""}>
              <button
                type="button"
                class="rf-claim"
                aria-pressed={on}
                aria-disabled={finished}
                onClick={() => !finished && toggle(s.id)}
              >
                <span class="rb" aria-hidden="true" />
                <span class="tx">{s.text}</span>
              </button>
              {verdict ? (
                <p class={`rf-verdict ${verdict.tone}`}>
                  <Icon name={verdict.icon} />
                  <span>
                    <b>{verdict.text}。</b>
                    {s.why}
                  </span>
                </p>
              ) : null}
              {finished && s.wrong && s.fix ? (
                <p class="rv-fix">
                  <span class="lab">正しい指示</span>
                  {s.fix
                    .split("==")
                    .map((part, k) => (k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>))}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div class="rv-pair one">
        {finished ? (
          <button class="btn solid" type="button" onClick={onDone}>
            次へ
            <Icon name="arrow_forward" />
          </button>
        ) : (
          <button class="btn solid" type="button" onClick={finish}>
            点検を終える
          </button>
        )}
      </div>
    </div>
  );
}
