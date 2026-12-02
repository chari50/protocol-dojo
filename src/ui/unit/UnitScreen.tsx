import { useCallback, useEffect, useLayoutEffect, useState } from "preact/hooks";
import { findUnit } from "../../content/load";
import { learnedTermIds } from "../../core/glossary";
import { returnTarget } from "../../core/progress/backtrack";
import { currentStep, isInProgress, type Step } from "../../core/progress/unit-step";
import { Icon } from "../parts/Icon";
import { useEvents, useLog } from "../shell/log-context";
import { href } from "../shell/router";
import { MentorNote } from "./MentorNote";
import { RequiresChips } from "./RequiresChips";
import { ReturnBand } from "./ReturnBand";
import { getUnitView, type PageControl, type UnitViewProps } from "./registry";
import { UnitFrame } from "./UnitFrame";

export function UnitScreen({ id }: { id: string }) {
  const unit = findUnit(id);
  const log = useLog();
  const events = useEvents();
  const step = unit ? currentStep(events, unit.id) : 1;
  const [advance, setAdvanceState] = useState<{ ok: boolean; hint?: string }>({ ok: true });
  const [page, setPageState] = useState<PageControl | null>(null);

  // The 「◯-◯ の確認に戻る」 band (段階2) when this is the unit the learner went back to.
  const back = returnTarget(events);
  const band = unit && back?.back_unit === unit.id ? back : null;

  // Opening a unit that is not in progress starts it (and records step 1).
  useEffect(() => {
    if (!unit || isInProgress(log.all(), unit.id)) return;
    const rt = returnTarget(log.all());
    const via =
      rt?.back_unit === unit.id
        ? { via: "backtrack", return_to: { unit_id: rt.unit_id, step: rt.step } }
        : undefined;
    log.append({ type: "unit_started", unit_id: unit.id, content_ver: unit.content_ver, payload: via });
    log.append({ type: "step_entered", unit_id: unit.id, payload: { step: 1 } });
  }, [unit, log]);

  // Each step decides again whether 「次へ」 is allowed. A layout effect, so the reset runs
  // before the view's own effects (which call setAdvance) instead of overwriting them.
  useLayoutEffect(() => {
    setAdvanceState({ ok: true });
    setPageState(null);
  }, [step]);

  const emit = useCallback<UnitViewProps["emit"]>(
    (e) => {
      if (!unit) return;
      const rt = e.type === "unit_completed" ? returnTarget(log.all()) : null;
      log.append({ ...e, unit_id: unit.id, content_ver: unit.content_ver });
      // A view completes the unit and then sets location.hash itself (「今日はここまで」
      // 「もう1つ」). When this is the unit the learner went back to, the original unit
      // opens instead, in place of the view's choice (one history entry).
      if (rt?.back_unit === unit.id) {
        const to = href.unit(rt.unit_id);
        queueMicrotask(() => location.replace(to));
      }
    },
    [log, unit],
  );
  const setAdvance = useCallback<UnitViewProps["setAdvance"]>(
    (ok, hint) => setAdvanceState({ ok, hint }),
    [],
  );
  const setPage = useCallback((p: PageControl | null) => setPageState(p), []);

  if (!unit) {
    return (
      <section class="sheet" style={{ marginTop: 0 }}>
        <h1>単元が見つかりません</h1>
        <p>
          <a href={href.home()}>ホームに戻る</a>
        </p>
      </section>
    );
  }
  const view = getUnitView(unit.sim);
  if (!view) throw new Error(`no unit view registered for sim "${unit.sim}" (${unit.path})`);

  const terms = learnedTermIds(events).length;
  const props: UnitViewProps = { unit, step, emit, setAdvance, setPage };
  const onNext = () => {
    if (step < 4) {
      log.append({ type: "step_entered", unit_id: unit.id, payload: { step: (step + 1) as Step } });
    } else {
      // Completing the unit the learner went back to opens the original unit again, at
      // the step it was left on (its log still has it there).
      const rt = returnTarget(log.all());
      log.append({ type: "unit_completed", unit_id: unit.id, content_ver: unit.content_ver });
      location.hash = rt?.back_unit === unit.id ? href.unit(rt.unit_id) : href.home();
    }
  };

  return (
    <UnitFrame
      title={`${unit.id} ${unit.title}`}
      step={step}
      goal={page && !page.first ? undefined : unit.goal}
      kicker={page?.kicker}
      stage={<view.Stage {...props} />}
      canAdvance={advance.ok}
      hint={advance.hint}
      nextLabel={step < 4 ? "次へ" : "完了"}
      onNext={page ? page.onNext : onNext}
      band={band ? <ReturnBand target={band} /> : undefined}
      entrance={
        <RequiresChips
          unit={unit}
          onOpen={(id) =>
            emit({ type: "primer_seen", payload: { concept_id: id, from_unit: unit.id, step: "predict" } })
          }
        />
      }
      barSlot={
        // The glossary chip is where TermPicker's card flies to ([data-glossary-target]).
        <a class="gl-target" href={href.glossary()} data-glossary-target>
          <Icon name="menu_book" />
          <span class="vh">用語集 </span>
          <span>{terms}</span>
          <span class="vh">個</span>
        </a>
      }
    >
      <view.Step {...props} />
      {step === 4 && <MentorNote note={unit.mentor_note} />}
    </UnitFrame>
  );
}
