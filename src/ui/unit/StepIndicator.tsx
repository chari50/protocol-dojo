import type { Step } from "../../core/progress/unit-step";

export const STEP_NAMES = ["予想", "触る", "確認", "用語"] as const;
export const STEP_LONG_NAMES = ["予想", "触る", "確認", "今日の用語"] as const;
export const STEP_MINUTES = ["30秒", "3分", "1分", "30秒"] as const;

export function StepIndicator({ step }: { step: Step }) {
  return (
    <ol class="steps" aria-label={`4ステップ中 ${step} ステップ目`}>
      {STEP_NAMES.map((name, i) => {
        const n = i + 1;
        const cls = n < step ? "done" : n === step ? "cur" : "";
        return (
          <li key={name} class={cls} aria-current={n === step ? "step" : undefined}>
            <i />
            <span>{name}</span>
          </li>
        );
      })}
    </ol>
  );
}
