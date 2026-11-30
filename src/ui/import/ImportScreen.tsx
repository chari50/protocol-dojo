import { useEffect, useRef, useState } from "preact/hooks";
import type { LearnerEvent } from "../../core/log";
import { decodeEvents, decodeFile, ImportError } from "../../core/log/import";
import { Icon } from "../parts/Icon";
import { useLog } from "../shell/log-context";
import { href } from "../shell/router";
import "./import.css";

type State =
  | { k: "loading" }
  | { k: "pick" }
  | { k: "ready"; events: LearnerEvent[]; fresh: number }
  | { k: "error"; message: string }
  | { k: "done"; added: string[] }
  | { k: "undone"; count: number };

const FALLBACK_MESSAGE = "学習記録を読み込めませんでした。リンクやファイルを作り直してください。";

function messageOf(e: unknown): string {
  return e instanceof ImportError ? e.message : FALLBACK_MESSAGE;
}

function Count({ n }: { n: number }) {
  return (
    <>
      <span class="mono">{n}</span>件
    </>
  );
}

/** File input dressed as a button (the input stays in the accessibility tree). */
export function FilePicker({ onText }: { onText: (text: string) => void }) {
  return (
    <label class="btn import-file">
      <Icon name="upload_file" />
      ファイルから取り込む
      <input
        class="vh"
        type="file"
        accept=".json,application/json,text/plain"
        onChange={(ev) => {
          const input = ev.currentTarget;
          const file = input.files?.[0];
          input.value = "";
          if (file) void file.text().then(onText, () => onText(""));
        }}
      />
    </label>
  );
}

/** #import=<payload>: confirm, import, and allow undo. #import alone: choose a file. */
export function ImportScreen({ payload }: { payload: string }) {
  const store = useLog();
  const [state, setState] = useState<State>(payload ? { k: "loading" } : { k: "pick" });
  const heading = useRef<HTMLHeadingElement>(null);

  const show = (events: LearnerEvent[]) => {
    const have = new Set(store.all().map((e) => e.event_id));
    const fresh = new Set(events.filter((e) => !have.has(e.event_id)).map((e) => e.event_id)).size;
    setState({ k: "ready", events, fresh });
  };

  useEffect(() => {
    if (!payload) return;
    let live = true;
    decodeEvents(payload).then(
      (events) => live && show(events),
      (e: unknown) => live && setState({ k: "error", message: messageOf(e) }),
    );
    return () => {
      live = false;
    };
  }, [payload]);

  // Move focus to the heading when the screen changes, so screen readers hear the result.
  useEffect(() => {
    if (state.k !== "loading") heading.current?.focus();
  }, [state.k]);

  const fromFile = (text: string) => {
    decodeFile(text).then(show, (e: unknown) => setState({ k: "error", message: messageOf(e) }));
  };

  const home = () => {
    location.hash = href.home();
  };

  return (
    <section class="sheet" aria-labelledby="import-h" style={{ marginTop: 0 }}>
      <h1 id="import-h" ref={heading} tabIndex={-1}>
        {state.k === "done"
          ? "取り込みました"
          : state.k === "undone"
            ? "取り消しました"
            : "学習記録の取り込み"}
      </h1>

      <div class="import-card" aria-live="polite">
        {state.k === "loading" && <p>リンクを読み込んでいます…</p>}

        {state.k === "pick" && (
          <>
            <p>別の端末で保存した学習記録のファイル（.json）を選んでください。</p>
            <div class="import-actions">
              <FilePicker onText={fromFile} />
              <button type="button" class="btn" onClick={home}>
                やめる
              </button>
            </div>
          </>
        )}

        {state.k === "ready" && state.fresh > 0 && (
          <>
            <p class="import-count">
              <Count n={state.fresh} />
              の記録を追加します
            </p>
            <p>
              別の端末の学習記録が
              <Count n={state.events.length} />
              入っています。そのうち
              <Count n={state.fresh} />
              が、この端末にまだない記録です。
            </p>
            <p class="import-note">取り込んでも、この端末にある記録は消えません。</p>
            <div class="import-actions">
              <button
                type="button"
                class="btn solid"
                onClick={() => setState({ k: "done", added: store.merge(state.events).added })}
              >
                取り込む
              </button>
              <button type="button" class="btn" onClick={home}>
                やめる
              </button>
            </div>
          </>
        )}

        {state.k === "ready" && state.fresh === 0 && (
          <>
            <p class="import-count">
              追加する記録は
              <Count n={0} />
              です
            </p>
            <p>
              {state.events.length > 0
                ? "この記録は、すべてこの端末に取り込み済みです。"
                : "この記録には、学習記録が入っていません。"}
            </p>
            <div class="import-actions">
              <button type="button" class="btn solid" onClick={home}>
                ホームへ
              </button>
            </div>
          </>
        )}

        {state.k === "done" && (
          <>
            <p class="import-count">
              <Count n={state.added.length} />
              の記録を追加しました
            </p>
            {state.added.length > 0 ? (
              <p class="import-note">
                まちがえて取り込んだときは「取り消す」を押すと、取り込む前に戻ります。
              </p>
            ) : (
              <p>この記録は、すべてこの端末に取り込み済みでした。</p>
            )}
            <div class="import-actions">
              {state.added.length > 0 && (
                <button
                  type="button"
                  class="btn"
                  onClick={() => {
                    store.remove(state.added);
                    setState({ k: "undone", count: state.added.length });
                  }}
                >
                  取り消す
                </button>
              )}
              <button type="button" class="btn solid" onClick={home}>
                ホームへ
              </button>
            </div>
          </>
        )}

        {state.k === "undone" && (
          <>
            <p>
              取り込んだ
              <Count n={state.count} />
              の記録を取り消しました。この端末の記録は、取り込む前の状態に戻っています。
            </p>
            <div class="import-actions">
              <button type="button" class="btn solid" onClick={home}>
                ホームへ
              </button>
            </div>
          </>
        )}

        {state.k === "error" && (
          <>
            <div class="import-status error" role="alert">
              <strong>読み込めませんでした</strong>
              <p>{state.message}</p>
            </div>
            <p class="import-note">
              送る側の端末にファイルを保存してある場合は、そのファイルからも取り込めます。
            </p>
            <div class="import-actions">
              <FilePicker onText={fromFile} />
              <button type="button" class="btn" onClick={home}>
                ホームへ
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
