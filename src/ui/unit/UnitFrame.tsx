import type { ComponentChildren } from "preact";
import type { Step } from "../../core/progress/unit-step";
import { Icon } from "../parts/Icon";
import { href } from "../shell/router";
import { STEP_LONG_NAMES, STEP_MINUTES, StepIndicator } from "./StepIndicator";
import "./unit.css";

interface Props {
  title: string;
  step: Step;
  goal?: string;
  /** Replaces the step name in the drawer's kicker (e.g. 「前提 1/2」 on a page before the 問い). */
  kicker?: string;
  stage: ComponentChildren;
  children: ComponentChildren;
  canAdvance: boolean;
  hint?: string;
  nextLabel: string;
  onNext: () => void;
  /** Right side of the top bar (e.g. the glossary chip). */
  barSlot?: ComponentChildren;
  /** Below 「この5分で学ぶこと」 on step 1 (the 「使う言葉」 chips). Same for every unit kind. */
  entrance?: ComponentChildren;
  /** Under the top bar on every step (the 「◯-◯ の確認に戻る」 band). Same for every unit kind. */
  band?: ComponentChildren;
}

/**
 * C「実験台」 layout: a sticky top bar with the 4-step indicator, the stage (what the
 * learner touches) on top, the drawer with the current step below, and a fixed
 * 「次へ」 bar. On wide screens the stage and drawer sit side by side.
 */
export function UnitFrame(p: Props) {
  return (
    <section class="unit" aria-label={`単元 ${p.title}`} data-step={p.step}>
      <div class="unitbar">
        <a class="icon-btn" href={href.home()} aria-label="ホームに戻る">
          <Icon name="close" />
        </a>
        <StepIndicator step={p.step} />
        <div class="unitbar-slot">{p.barSlot}</div>
      </div>
      {p.band}
      <div class="unit-body">
        <div class="stage">{p.stage}</div>
        <div class="sheet">
          <div class="step-kicker">
            <span class="no">{p.step} / 4</span>
            {p.kicker ?? STEP_LONG_NAMES[p.step - 1]}
            <span class="tm">
              <Icon name="schedule" />
              {STEP_MINUTES[p.step - 1]}
            </span>
          </div>
          {p.step === 1 && p.goal ? (
            <div class="unit-goal">
              <b>この5分で学ぶこと</b>
              <span>{p.goal}</span>
            </div>
          ) : null}
          {p.step === 1 && p.goal ? p.entrance : null}
          {p.children}
          <p class="saved" aria-live="polite">
            ここまで保存済み
          </p>
        </div>
      </div>
      <div class="nextbar">
        <span class="hint">{p.hint}</span>
        <button class="btn solid" type="button" disabled={!p.canAdvance} onClick={p.onNext}>
          {p.nextLabel}
          <Icon name="arrow_forward" />
        </button>
      </div>
    </section>
  );
}
