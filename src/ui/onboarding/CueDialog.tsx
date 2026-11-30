import { useEffect, useRef, useState } from "preact/hooks";
import { firstCourseUnit, units } from "../../content/load";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { currentEnv, shouldShowAddToHome } from "./add-to-home";
import { CUES, type CueId, cuePayload, MAX_CUE_CHARS, shouldOfferCue } from "./cue";
import "./onboarding.css";

/**
 * The one-tap きっかけ picker. Reused by the after-first-unit dialog, and meant for the
 * おかえり screen too (choose again). Calls `onChosen` after the event is stored.
 */
export function CuePicker({ onChosen }: { onChosen: (label: string) => void }) {
  const log = useLog();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (typing) inputRef.current?.focus();
  }, [typing]);

  const choose = (id: CueId, typed = "") => {
    const payload = cuePayload(id, typed);
    if (!payload) return;
    log.append({ type: "trigger_set", payload });
    onChosen(payload.label);
  };

  return (
    <div class="cue-picker">
      <ul class="cue-list">
        {CUES.map((c) => (
          <li key={c.id}>
            <button class="cue" type="button" onClick={() => choose(c.id)}>
              <Icon name={c.icon} />
              {c.label}
            </button>
          </li>
        ))}
        <li>
          <button
            class="cue"
            type="button"
            aria-expanded={typing}
            aria-controls="cue-own"
            onClick={() => setTyping((v) => !v)}
          >
            <Icon name="edit" />
            自分で書く
          </button>
        </li>
      </ul>
      {typing ? (
        <form
          id="cue-own"
          class="cue-own"
          onSubmit={(e) => {
            e.preventDefault();
            choose("custom", text);
          }}
        >
          <label for="cue-own-input">いつ・何のあとに開きますか</label>
          <div class="cue-own-row">
            <input
              id="cue-own-input"
              ref={inputRef}
              type="text"
              maxLength={MAX_CUE_CHARS}
              placeholder="例: 朝の点検のあと"
              value={text}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
            />
            <button class="btn solid" type="submit" disabled={!text.trim()}>
              決める
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** Steps to add the site to the iPhone home screen (Safari only). */
export function AddToHomeGuide() {
  return (
    <div class="a2hs">
      <h2 id="a2hs-h" class="a2hs-title">
        ホーム画面に追加すると、記録が消えにくくなります
      </h2>
      <p>
        iPhone の Safari
        では、このサイトを開かない日が7日続くと、この端末の学習記録が消えることがあります。ホーム画面に追加して、そこから開くと消えにくくなります。
      </p>
      <ol class="a2hs-steps">
        <li>
          画面の下にある共有ボタン
          <span class="a2hs-ic">
            <Icon name="ios_share" />
          </span>
          を押します。見当たらないときは「…」を押してから「共有」を選びます。
        </li>
        <li>一覧を下に動かして「ホーム画面に追加」を選びます。</li>
        <li>右上の「追加」を押します。</li>
      </ol>
    </div>
  );
}

type Phase = "pick" | "chosen" | "guide";

/**
 * Shown on the home once, right after the first unit of the course (the first required
 * unit in course order) is completed for the first time: 「次はいつ・
 * 何のあとに開く？」, then (iPhone Safari only) how to add the site to the home screen.
 */
export function CueDialog() {
  const log = useLog();
  const events = useEvents();
  const first = firstCourseUnit(units)?.id;
  const [open, setOpen] = useState(() => shouldOfferCue(events, first));
  const [phase, setPhase] = useState<Phase>("pick");
  const [chosen, setChosen] = useState("");
  const [iosGuide] = useState(() => shouldShowAddToHome(currentEnv()));
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!open || !d || d.open) return;
    try {
      d.showModal();
    } catch {
      d.setAttribute("open", "");
    }
  }, [open]);

  // The pressed option is gone after a choice: move focus to the result's 「閉じる」.
  useEffect(() => {
    if (phase !== "pick") ref.current?.querySelector<HTMLButtonElement>(".cue-close")?.focus();
  }, [phase]);

  const close = () => {
    ref.current?.close();
    setOpen(false);
  };
  const skip = () => {
    log.append({ type: "trigger_skipped" });
    if (iosGuide) setPhase("guide");
    else close();
  };

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      class="cue-dialog"
      aria-labelledby={phase === "guide" ? "a2hs-h" : "cue-h"}
      onCancel={(e) => {
        // Esc: same as 「あとで決める」 while picking, otherwise just close.
        e.preventDefault();
        if (phase === "pick") skip();
        else close();
      }}
    >
      {phase === "pick" ? (
        <>
          <p class="eyebrow">{first} を終えました</p>
          {/* focus the question first, so no option looks pre-selected */}
          <h2 id="cue-h" tabIndex={-1} autofocus>
            次は、いつ開きますか？
          </h2>
          <p class="cue-lead">開くきっかけを1つ決めておくと、続けやすくなります。あとから変えられます。</p>
          <CuePicker
            onChosen={(label) => {
              setChosen(label);
              setPhase(iosGuide ? "guide" : "chosen");
            }}
          />
          <button class="cue-later" type="button" onClick={skip}>
            あとで決める
          </button>
        </>
      ) : (
        <>
          {phase === "chosen" ? (
            <h2 id="cue-h" class="cue-done">
              <Icon name="check_circle-fill" />
              <span>次に開くきっかけを「{chosen}」にしました。</span>
            </h2>
          ) : (
            <>
              {chosen ? (
                <p class="cue-done" role="status">
                  <Icon name="check_circle-fill" />
                  <span>次に開くきっかけを「{chosen}」にしました。</span>
                </p>
              ) : null}
              <AddToHomeGuide />
            </>
          )}
          <button class="btn solid cue-close" type="button" onClick={close}>
            閉じる
          </button>
        </>
      )}
    </dialog>
  );
}
