import { Icon } from "../../parts/Icon";
import { useLog } from "../../shell/log-context";
import { type DrillProps, defineDrill } from "./drill/drill";
import { drillState } from "./drill/state";
import {
  CHOICE_ORDER,
  CHOICES,
  type ChoiceKey,
  choiceOf,
  LINES,
  LOG_MASKED,
  LOG_RAW,
  lineText,
  SECRET_DONE,
  SECRET_VARIANTS,
  SECRET_WORDS,
  SECRETS_FILE,
  SECRETS_LINES,
  type SecretVariant,
  secretFeedback,
  secretProgress,
  secretSheetStage,
  secretSheetTouch,
  secretVars,
  variantYaml,
} from "./secret-variants";
import "./intro.css";
import "./safety.css";
import "./send.css";

/**
 * Unit 8-2 「トークンはどこに置く？」: lines of a gateway.yaml the AI wrote, one at a time;
 * each is placed as 「このまま」 or 「中身は外、ここには名前」. Each pick is a sim_action
 * `place` with the line's key.
 */

type P = DrillProps<SecretVariant>;

function Tiles({ done, now }: { done: readonly string[]; now?: string }) {
  return (
    <ul class="pr-tiles sf-tiles sf-svc" aria-label="設定ファイルの行">
      {LINES.map((l, i) => {
        const on = done.includes(l.key);
        return (
          <li key={l.key} class={`${on ? "ok" : ""}${now === l.key ? " now" : ""}`} data-line={l.key}>
            <b>
              {i + 1}. {l.yamlKey}
            </b>
            <span class="pr-proto">
              {on ? (l.fixed.startsWith(`${l.yamlKey}:`) ? "このまま" : "名前に") : "？"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Stage(p: P) {
  const { step, s, unit, emit } = p;
  if (step === 1)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <figure class="wo-json dr-json sc-file" data-testid="sc-file">
          <figcaption class="cap">チームの共有フォルダの gateway.yaml（一部）</figcaption>
          {variantYaml(s.variant).join("\n")}
        </figure>
      </div>
    );
  if (step === 2) return <TouchStage s={s} unitId={unit.id} emit={emit} />;
  if (step === 3)
    return (
      <div class="wo-scene dr-pad hs-scene">
        <ul class="hs-flow" aria-label="検証の場面">
          <li>
            <Icon name="share" />
            <span>チームの共有フォルダ: gateway.yaml（3人が開ける）</span>
          </li>
          <li>
            <Icon name="router" />
            <span>ゲートウェイ機: 検証用の1台（3人がログインして試す）</span>
          </li>
          <li>
            <Icon name="lock" />
            <span>管理者: API のトークンを渡す</span>
          </li>
        </ul>
      </div>
    );
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles done={LINES.map((l) => l.key)} />
    </div>
  );
}

function TouchStage({ s, unitId, emit }: { s: P["s"]; unitId: string; emit: P["emit"] }) {
  const log = useLog();
  const prog = secretProgress(s.actions);
  const line = prog.current;
  const pick = (value: ChoiceKey) => {
    const now = secretProgress(drillState(log.all(), unitId, SECRET_VARIANTS, "").actions);
    if (!now.current) return;
    emit({
      type: "sim_action",
      variant_id: s.variant.id,
      payload: { action: "place", line: now.current.key, pick: value },
    });
  };
  const last = prog.last;
  return (
    <div class="wo-scene dr-pad pr-scene">
      <Tiles done={prog.done} now={line?.key} />
      {line ? (
        <div class="pr-ask">
          <p class="pr-card sf-card" data-testid="sc-card">
            <span>AI が書いた gateway.yaml の行（{line.where} の中）</span>
            <code class="sc-line">{lineText(line)}</code>
            <b>この行は？</b>
          </p>
          <fieldset class="pr-picks sf-picks" aria-label="この行の扱い">
            {CHOICE_ORDER.map((k) => (
              <button key={k} type="button" class="pr-pick sf-pick" onClick={() => pick(k)}>
                {CHOICES[k]}
              </button>
            ))}
          </fieldset>
        </div>
      ) : (
        <div class="pr-ask">
          <p class="pr-done">
            <Icon name="check_circle-fill" />
            <span>
              全部の行を見ました。
              <small>{SECRET_DONE}</small>
            </span>
          </p>
          <figure class="wo-json dr-json sc-yaml" data-testid="sc-secrets">
            <figcaption class="cap">{SECRETS_FILE}（root だけが読める）</figcaption>
            {SECRETS_LINES.join("\n")}
          </figure>
          <figure class="wo-json dr-json sc-yaml" data-testid="sc-log">
            <figcaption class="cap">ログに出る文の伏せ字</figcaption>
            {`${LOG_RAW}\n↓\n${LOG_MASKED}`}
          </figure>
        </div>
      )}
      <p class="pr-fb" aria-live="polite" data-testid="sc-fb">
        {last ? secretFeedback(last) : ""}
        {last?.right && choiceOf(last.line) === "move" ? ` 直した行: ${last.line.fixed}` : ""}
      </p>
    </div>
  );
}

function Touch({ s }: P) {
  const prog = secretProgress(s.actions);
  return (
    <>
      <dl class="p1-points" aria-label="ことば">
        {SECRET_WORDS.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
      </dl>
      <div class="wo-tried-h">
        <span>見た行</span>
        <span data-testid="line-count">
          {prog.done.length} / {LINES.length}
        </span>
      </div>
    </>
  );
}

/** 用語と完了: how the product keeps secrets out of files and logs. */
function AfterTerm() {
  return (
    <p class="sf-product">
      <Icon name="verified_user" />
      <span>
        製品の例: この道場が手本にしている facility-point-gateway（GitHub
        で公開されている、読み取り専用のゲートウェイ）は、API のトークン・OPC UA
        のパスワードを、環境変数の名前（token_env・password_env）でだけ受け取ります。中身は secrets.env に
        root だけが読める形で置き、起動するときに渡します。ログに出る文からは、その中身を伏せ字にします。
      </span>
    </p>
  );
}

defineDrill<SecretVariant>({
  sim: "secret",
  variants: SECRET_VARIANTS,
  nextPreviewUnit: "8-3",
  vars: secretVars,
  Stage,
  Touch,
  AfterTerm,
  sheetTouch: () => secretSheetTouch(),
  sheetStage: secretSheetStage,
  touchGate: (s) =>
    secretProgress(s.actions).finished
      ? { ok: true, hint: "全部の行を見ました" }
      : { ok: false, hint: "全部の行の扱いを選ぶと次へ進めます" },
});
