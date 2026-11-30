import { AHU_VIEWS, type AhuView, drawAhu } from "./ahu-drawing";
import "./ahu.css";

let markup: string | null = null;

interface Props {
  view?: AhuView;
  /** Keep the right end in view on narrow screens (used when the stage is a thin strip). */
  alignEnd?: boolean;
  /** Hide the RA-T callout (e.g. when a caption says the same thing). */
  callout?: boolean;
  label?: string;
}

/** The AHU-1 cutaway illustration. The drawing is built once and reused. */
export function AhuCutaway({ view = "full", alignEnd = false, callout = true, label }: Props) {
  markup ??= drawAhu();
  return (
    <svg
      class={`ahu${callout ? "" : " no-callout"}`}
      viewBox={AHU_VIEWS[view]}
      preserveAspectRatio={alignEnd ? "xMaxYMid meet" : "xMidYMid meet"}
      role="img"
      aria-label={
        label ??
        "空調機 AHU-1 の断面図。外気ダンパー、フィルター、冷却コイル、遠心送風機とモーターがあり、上の還気ダクトに温度センサーが付いています。"
      }
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
