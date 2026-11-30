import { useEffect, useState } from "preact/hooks";
import type { Unit } from "../../../content";
import { findUnit } from "../../../content/load";
import { WORD_ORDERS, type WordOrder } from "../../../engine";
import { AhuCutaway } from "../../parts/ahu";
import { Controller } from "../../parts/controller";
import { ControllerCabinet } from "../../parts/controller-cabinet";
import { Icon } from "../../parts/Icon";
import { useEvents, useLog } from "../../shell/log-context";
import { href } from "../../shell/router";
import { registerUnitView, type UnitViewProps } from "../registry";
import {
  fill,
  parseWordorderContent,
  splitBlank,
  splitMarks,
  type WordorderContent,
} from "./wordorder-content";
import { canLeaveTouch, nextOrder, type WordorderState, wordorderState } from "./wordorder-state";
import "./wordorder.css";
// Review questions of word-order units (おまけ・30秒).
import "./wordorder-review";

/** The unit 1-1 points to next (read by the home screen from a sim_action payload). */
const NEXT_PREVIEW_UNIT = "1-2";

const contentCache = new WeakMap<Unit, WordorderContent>();
function contentOf(unit: Unit): WordorderContent {
  let c = contentCache.get(unit);
  if (!c) {
    c = parseWordorderContent(unit.sections);
    contentCache.set(unit, c);
  }
  return c;
}

function useWordorder(unit: Unit) {
  const events = useEvents();
  const content = contentOf(unit);
  const s = wordorderState(events, unit.id);
  const vars = { value: s.variant.cloud, measured: String(s.variant.measured) };
  return { s, content, t: (text: string) => fill(text, vars) };
}

/* ------------------------------------------------------------------ stage */

function Stage({ unit, step, emit }: UnitViewProps) {
  const { s } = useWordorder(unit);
  const v = s.variant;
  return (
    <div class="wo-stage" data-step={step}>
      {step === 1 && (
        <div class="wo-scene">
          <AhuCutaway view="sensor" />
          <span class="wo-cloudchip">
            <Icon name="cloud" />
            クラウド画面 <b>{v.cloud}℃</b>
          </span>
        </div>
      )}
      {step === 2 && <TouchStage unitId={unit.id} s={s} emit={emit} />}
      {step === 3 && (
        <div class="wo-scene">
          <div class="wo-strip-cap">
            AHU-1 · 還気温度センサー
            <br />
            現場の携帯温度計は {v.measured}℃
          </div>
          <AhuCutaway view="full" alignEnd callout={false} />
        </div>
      )}
      {step === 4 && (
        <div class="wo-scene">
          <ControllerCabinet value={v.cloud} />
        </div>
      )}
    </div>
  );
}

function TouchStage({ unitId, s, emit }: { unitId: string; s: WordorderState; emit: UnitViewProps["emit"] }) {
  const log = useLog();
  const v = s.variant;
  const d = v.decode(s.order);
  const go = (dir: 1 | -1) => {
    // Read the log again so quick repeated taps never act on a stale render.
    const order = nextOrder(wordorderState(log.all(), unitId).order, dir);
    const r = v.decode(order);
    emit({
      type: "sim_action",
      variant_id: v.id,
      payload: { action: "order", order, value: r.text, matches: r.matches },
    });
  };
  const say = `ワード順 ${s.order}。液晶の値は ${d.text}${d.matches ? " 度" : "、温度として意味のない値"}。携帯温度計の ${v.measured} 度と${d.matches ? "合います" : "合いません"}。`;
  return (
    <div class="wo-scene wo-ctl">
      <Controller
        registers={v.registers}
        order={s.order}
        valueText={d.text}
        plausible={d.matches}
        onPrev={() => go(-1)}
        onNext={() => go(1)}
        say={say}
      />
      <div class={`wo-compare${d.matches ? " lit" : ""}`}>
        <div class="wo-cmp">
          <Icon name="cloud" />
          <span>
            <span class="t">クラウド画面</span>
            <b>{v.cloud}℃</b>
          </span>
        </div>
        <div class="wo-cmp field">
          <svg viewBox="0 0 22 40" aria-hidden="true">
            <rect x="3" y="1" width="16" height="22" rx="4" fill="var(--signal-fill)" />
            <rect x="5.5" y="4" width="11" height="8" rx="1.5" fill="var(--lcd-bg)" />
            <circle cx="11" cy="17" r="2.2" fill="var(--ctl-key)" />
            <rect x="10" y="23" width="2" height="16" rx="1" fill="var(--steel-t)" />
          </svg>
          <span>
            <span class="t">
              現場の携帯温度計<b>{v.measured}℃</b>
            </span>
            <span class={`wo-verdict ${d.matches ? "ok" : "ng"}`} data-testid="verdict">
              <Icon name={d.matches ? "check" : "close"} />
              {d.matches ? "実測と合う" : "実測と合わない"}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ drawer */

function Step(props: UnitViewProps) {
  const { step } = props;
  if (step === 1) return <PredictStep {...props} />;
  if (step === 2) return <TouchStep {...props} />;
  if (step === 3) return <CheckStep {...props} />;
  return <TermStep {...props} />;
}

/** Tell the frame whether 「次へ」 is allowed, whenever that changes. */
function useAdvance(setAdvance: UnitViewProps["setAdvance"], ok: boolean, hint: string) {
  useEffect(() => setAdvance(ok, hint), [setAdvance, ok, hint]);
}

function Note() {
  return (
    <p class="wo-note">
      <Icon name="info" />
      採点はしません。外れても大丈夫、そのほうが記憶に残ります
    </p>
  );
}

function PredictStep({ unit, emit, setAdvance }: UnitViewProps) {
  const { s, content, t } = useWordorder(unit);
  const p = content.predict;
  const [picked, setPicked] = useState<number | null>(null);
  useAdvance(
    setAdvance,
    s.prediction !== null,
    s.prediction ? "予想を記録しました" : "選んで決定すると次へ進めます",
  );
  const commit = (sure: boolean) => {
    if (picked === null || s.prediction) return;
    const opt = p.options[picked];
    emit({
      type: "prediction",
      variant_id: s.variant.id,
      payload: { choice: String(picked), text: opt ? t(opt.text) : "", sure, correct: Boolean(opt?.correct) },
    });
  };
  const [ansHead, ...ansRest] = p.answer.split("。");
  return (
    <div class="wo-step">
      <p class="wo-q">{t(p.question)}</p>
      {s.prediction === null ? (
        <>
          <fieldset class="wo-opts" aria-label="予想の選択肢">
            {p.options.map((o, i) => (
              <button
                key={o.text}
                class="wo-opt"
                type="button"
                aria-pressed={picked === i}
                onClick={() => setPicked(i)}
              >
                <span class="rb" />
                <span>{t(o.text)}</span>
              </button>
            ))}
          </fieldset>
          <div class="wo-pair">
            <button class="btn solid" type="button" disabled={picked === null} onClick={() => commit(true)}>
              確信ありで決定
            </button>
            <button class="btn" type="button" disabled={picked === null} onClick={() => commit(false)}>
              たぶんで決定
            </button>
          </div>
        </>
      ) : (
        <>
          <div class="wo-mine">
            <Icon name="how_to_vote-fill" />
            <span>
              <small>あなたの予想</small>
              {s.prediction.sure ? "確信あり" : "たぶん"}・{t(p.options[s.prediction.choice]?.text ?? "")}
            </span>
          </div>
          <div class="wo-reveal" aria-live="polite">
            <b>{ansHead}。</b>
            <p>{ansRest.filter(Boolean).join("。")}。</p>
          </div>
        </>
      )}
      <Note />
    </div>
  );
}

function TouchStep({ unit, setAdvance }: UnitViewProps) {
  const { s, content, t } = useWordorder(unit);
  const v = s.variant;
  const opts = content.predict.options;
  const pred = s.prediction;
  const ok = canLeaveTouch(s);
  useAdvance(
    setAdvance,
    ok,
    s.found
      ? "実測と合う並べ方が見つかりました"
      : ok
        ? "4通りすべて試しました"
        : "正しい並べ方を見つけるか、4通りすべて試すと次へ進めます",
  );
  let echo: string | null = null;
  if (pred) {
    const o = opts[pred.choice];
    const extra = o?.correct
      ? "あとは並べ方です。"
      : pred.choice === opts.length - 1
        ? "ここで確かめましょう。"
        : "外れた分だけ、記憶に残りやすくなります。";
    echo = `あなたの予想：${t(o?.text ?? "")}（${pred.sure ? "確信あり" : "たぶん"}）。${extra}`;
  }
  return (
    <div class="wo-step">
      {echo && (
        <p class="wo-echo">
          <Icon name="how_to_vote-fill" />
          <span>{echo}</span>
        </p>
      )}
      <p class="wo-q">{t(content.touch.instruction)}</p>
      <div class="wo-tried-h">
        <span>試した並べ方</span>
        <span>{s.seen.length} / 4</span>
      </div>
      <ul class="wo-tried" aria-label="試した並べ方と結果">
        {WORD_ORDERS.map((o: WordOrder) => {
          const seen = s.seen.includes(o);
          const d = v.decode(o);
          const cls = `${seen ? (d.matches ? "ok" : "ng") : "unseen"}${o === s.order ? " now" : ""}`;
          return (
            <li key={o} class={cls} data-order={o}>
              <span class="o">{o}</span>
              <span class="v">{seen ? d.text : "—"}</span>
              <span class="m">
                {seen ? (
                  <>
                    <Icon name={d.matches ? "check_circle-fill" : "cancel"} />
                    {d.matches ? "実測と合う" : "合わない"}
                  </>
                ) : (
                  "まだ"
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const WHOLE = [
  {
    id: "missing",
    icon: "playlist_add",
    label: "足りないものがある",
    fb: "惜しいです。はっきり誤っている説明が、ほかに1つあります。",
  },
  {
    id: "undecidable",
    icon: "help",
    label: "この情報では決められない",
    fb: "実は、この情報で決められます。さっき並べ方を変えたときの結果を思い出してください。",
  },
] as const;

function CheckStep({ unit, emit, setAdvance }: UnitViewProps) {
  const { s, content } = useWordorder(unit);
  const c = content.check;
  const [fb, setFb] = useState("");
  useAdvance(
    setAdvance,
    s.fixed,
    s.fixed ? "正しい指示を確認したら次へ" : `誤っていると思う${unit.claim_noun}をタップしてください`,
  );
  const wrongHint = () =>
    emit({
      type: "hint_used",
      variant_id: s.variant.id,
      payload: { level: Math.min(3, s.wrongAnswers + 1) },
    });
  const tap = (i: number) => {
    if (s.fixed) return;
    const correct = Boolean(c.statements[i]?.correct);
    emit({
      type: "check_answer",
      variant_id: s.variant.id,
      payload: correct
        ? { answer: `statement-${i}`, correct, fixed: true }
        : { answer: `statement-${i}`, correct },
    });
    if (!correct) {
      wrongHint();
      setFb(`その${unit.claim_noun}は合っています。ほかの${unit.claim_noun}も見てみましょう。`);
    } else setFb("");
  };
  const whole = (w: (typeof WHOLE)[number]) => {
    if (s.fixed) return;
    emit({ type: "check_answer", variant_id: s.variant.id, payload: { answer: w.id, correct: false } });
    wrongHint();
    setFb(w.fb);
  };
  return (
    <div class="wo-step">
      <p class="wo-q">{c.question}</p>
      <div class="wo-ai">
        <div class="wo-ai-head">
          <Icon name="smart_toy" />
          AIの回答<span class="who">{c.asked}</span>
        </div>
        {c.statements.map((st, i) => {
          const isWrong = s.fixed && st.correct;
          const isOk = s.checkedOk.includes(i) || (s.fixed && !st.correct);
          return (
            <button
              key={st.text}
              type="button"
              class={`wo-stmt${isWrong ? " is-wrong" : ""}${isOk ? " is-ok" : ""}`}
              aria-disabled={s.fixed}
              onClick={() => tap(i)}
            >
              <span class="ln">{i + 1}</span>
              <span class="tx">
                {isWrong ? (
                  <>
                    <span class="old">{st.text}</span>
                    <span class="new">
                      <span class="lab">正しい指示</span>
                      {splitMarks(c.fix).map((part, k) =>
                        k % 2 ? <mark key={k}>{part}</mark> : <span key={k}>{part}</span>,
                      )}
                    </span>
                  </>
                ) : (
                  st.text
                )}
              </span>
              <span class="mk" aria-hidden="true">
                <Icon name={isWrong ? "priority_high" : "check"} />
              </span>
              {isWrong && <span class="vh">（誤っている{unit.claim_noun}）</span>}
              {isOk && !isWrong && <span class="vh">（合っている{unit.claim_noun}）</span>}
            </button>
          );
        })}
      </div>
      {!s.fixed && (
        <div class="wo-whole">
          {WHOLE.map((w) => (
            <button key={w.id} class="btn" type="button" onClick={() => whole(w)}>
              <Icon name={w.icon} />
              {w.label}
            </button>
          ))}
        </div>
      )}
      <p class="wo-fb" aria-live="polite">
        {s.fixed ? "" : fb}
      </p>
      {s.fixed && (
        <div class="wo-fix">
          <p class="yes">
            <Icon name="check_circle-fill" />
            そこです。
          </p>
          <p>{c.explain}</p>
        </div>
      )}
    </div>
  );
}

function TermStep({ unit, emit, setAdvance }: UnitViewProps) {
  const { s, content } = useWordorder(unit);
  const y = content.term;
  const [before, blank, after] = splitBlank(y.definition);
  const [miss, setMiss] = useState<number | null>(null);
  useAdvance(setAdvance, s.termAdded, s.termAdded ? "" : "定義に合うことばを選ぶと完了できます");
  const nameMatch = /^(.+?)（(.+)）$/.exec(y.name);
  const pick = (i: number) => {
    if (s.termAdded) return;
    const chip = y.chips[i];
    const correct = Boolean(chip?.correct);
    emit({ type: "sim_action", variant_id: s.variant.id, payload: { action: "chip", chip: i, correct } });
    if (correct) {
      emit({ type: "term_added", payload: { term_id: unit.term_id, mode: "chip" } });
      emit({ type: "sim_action", payload: { action: "next_preview", next_preview_unit: NEXT_PREVIEW_UNIT } });
      setMiss(null);
    } else setMiss(i);
  };
  const finish = (more: boolean) => {
    emit({ type: "unit_completed", payload: { next_preview_unit: NEXT_PREVIEW_UNIT } });
    location.hash = more && findUnit(NEXT_PREVIEW_UNIT) ? href.unit(NEXT_PREVIEW_UNIT) : href.home();
  };
  const chosen = s.termAdded ? blank : miss !== null ? (y.chips[miss]?.text ?? "") : "";
  return (
    <div class="wo-step">
      <figure class="wo-json">
        <figcaption class="cap">クラウドへ送るデータ</figcaption>
        {"{\n  "}
        <span class="k">"point_id"</span>
        {': "AHU-1.RA-T",\n  '}
        <span class="nw">
          <span class="k">"value"</span>: {s.variant.cloud}
        </span>
        <span class="nwtag">← 今日ふえた</span>
        {"\n}"}
      </figure>
      <p class="wo-q wo-name">{y.intro}</p>
      <div class={`wo-term${s.termAdded ? " in" : ""}`}>
        {s.termAdded && (
          <span class="added">
            <Icon name="check" />
            用語集に追加
          </span>
        )}
        <div class="hd">
          <b>{nameMatch?.[1] ?? y.name}</b>
          {nameMatch?.[2] && <span>{nameMatch[2]}</span>}
        </div>
        <p>
          {before}
          <span class={`wo-blank${s.termAdded ? " ok" : miss !== null ? " ng" : ""}`}>
            {chosen || "　　　"}
          </span>
          {after}
        </p>
      </div>
      {!s.termAdded && (
        <>
          <p class="wo-sub">空いているところに入ることばを選んでください。</p>
          <fieldset class="wo-chips" aria-label="定義に入ることば">
            {y.chips.map((ch, i) => (
              <button
                key={ch.text}
                type="button"
                class={`wo-chip${miss === i ? " ng" : ""}`}
                aria-pressed={miss === i}
                onClick={() => pick(i)}
              >
                {ch.text}
              </button>
            ))}
          </fieldset>
          <p class="wo-fb" aria-live="polite">
            {miss !== null ? "もう一度、さっき触った2つのレジスタを思い出してください。" : ""}
          </p>
        </>
      )}
      {s.termAdded && (
        <div class="wo-end">
          <p class="wo-can">{y.canDo}</p>
          <div class="wo-tomorrow">
            <Icon name="wb_twilight" />
            <div>
              <small>明日の問い</small>
              <b>{y.tomorrow}</b>
            </div>
          </div>
          <div class="wo-pair wo-endpair">
            <button class="btn" type="button" onClick={() => finish(false)}>
              今日はここまで
            </button>
            <button class="btn" type="button" onClick={() => finish(true)}>
              もう1つ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

registerUnitView("wordorder", { Stage, Step });
