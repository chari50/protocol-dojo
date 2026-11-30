import { useEffect, useState } from "preact/hooks";
import { encodeEvents, encodeFile } from "../../core/log/import";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { href } from "../shell/router";
import "./import.css";

/** Links longer than this are unreliable in chat apps and some browsers; offer a file instead. */
export const MAX_LINK_LENGTH = 2000;

type Status =
  | { k: "idle" }
  | { k: "busy" }
  | { k: "empty" }
  | { k: "shared" }
  | { k: "copied"; link: string }
  | { k: "manual"; link: string }
  | { k: "file"; url: string; name: string; count: number };

/** The link that opens the import screen on another device (same address, different hash). */
export function importLink(payload: string): string {
  return `${location.href.split("#")[0]}${href.import(payload)}`;
}

function fileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `protocol-dojo-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 「別の端末に引き継ぐ」: puts the whole learner log into a #import= link and hands it to
 * the system share sheet or the clipboard. Nothing is sent by this app; the person carries the link.
 */
export function ShareProgress() {
  const log = useLog();
  useEvents(); // re-render when the log changes
  // Send the events exactly as stored: the other device reads old unit numbers itself.
  const events = log.raw();
  const [status, setStatus] = useState<Status>({ k: "idle" });

  // Release the download URL when it is replaced or the card goes away.
  useEffect(() => {
    if (status.k !== "file") return;
    const { url } = status;
    return () => URL.revokeObjectURL(url);
  }, [status]);

  const start = async () => {
    if (events.length === 0) {
      setStatus({ k: "empty" });
      return;
    }
    setStatus({ k: "busy" });
    const link = importLink(await encodeEvents(events));
    if (link.length > MAX_LINK_LENGTH) {
      const blob = new Blob([encodeFile(events)], { type: "application/json" });
      setStatus({ k: "file", url: URL.createObjectURL(blob), name: fileName(), count: events.length });
      return;
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "プロトコル道場の学習記録", url: link });
        setStatus({ k: "shared" });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          setStatus({ k: "idle" });
          return;
        }
        // Share sheet not allowed here: fall back to the clipboard.
      }
    }
    setStatus((await copy(link)) ? { k: "copied", link } : { k: "manual", link });
  };

  return (
    <section class="share" aria-labelledby="share-h">
      <h2 id="share-h">
        <Icon name="devices" />
        別の端末で続ける
      </h2>
      <p class="import-note">
        この端末の学習記録をリンクにして、別の端末で開くと取り込めます。プロトコル道場は記録をどこにも送信しません。
      </p>
      <div class="import-actions">
        <button type="button" class="btn solid" onClick={() => void start()} disabled={status.k === "busy"}>
          別の端末に引き継ぐ
        </button>
      </div>

      <div aria-live="polite">
        {status.k === "empty" && (
          <p class="import-status">
            まだ引き継ぐ学習記録がありません。単元を進めると、ここから引き継げます。
          </p>
        )}
        {status.k === "shared" && (
          <p class="import-status">共有の画面を開きました。別の端末でリンクを開くと、記録を取り込めます。</p>
        )}
        {(status.k === "copied" || status.k === "manual") && (
          <div class="import-status">
            <p>
              {status.k === "copied"
                ? "リンクをコピーしました。別の端末のブラウザに貼り付けて開いてください。"
                : "コピーできませんでした。下のリンクを選んでコピーしてください。"}
            </p>
            <label>
              <span class="vh">引き継ぎ用のリンク</span>
              <input
                class="import-link"
                readOnly
                value={status.link}
                onFocus={(ev) => ev.currentTarget.select()}
                data-testid="import-link"
              />
            </label>
          </div>
        )}
        {status.k === "file" && (
          <div class="import-status">
            <p>
              記録が {status.count}件
              あり、リンクにすると長くなりすぎます。ファイルに保存して別の端末に移し、別の端末で「ファイルから取り込む」を選んでください。
            </p>
            <a class="btn" href={status.url} download={status.name} style={{ marginTop: 8 }}>
              <Icon name="download" />
              ファイルに保存する
            </a>
          </div>
        )}
      </div>

      <a class="import-inline" href={href.import()}>
        <Icon name="upload_file" />
        ファイルから取り込む
      </a>
    </section>
  );
}
