import { useState } from "preact/hooks";
import { Icon } from "../parts/Icon";
import { applyTheme, nextTheme, readTheme } from "../theme/theme";
import { href } from "./router";

export function BrandMark() {
  return (
    <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" />
      <circle cx="12" cy="12" r="3.2" fill="currentColor" />
      <path d="M12 2v5M12 17v5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}

export function ThemeButton() {
  const [choice, setChoice] = useState(readTheme);
  return (
    <button
      class="icon-btn"
      type="button"
      aria-label="表示テーマを切り替え"
      onClick={() => {
        const next = nextTheme(choice);
        applyTheme(next);
        setChoice(next);
      }}
    >
      <Icon name="contrast" />
    </button>
  );
}

export function TopBar() {
  return (
    <header class="topbar">
      <a class="brand" href={href.home()}>
        <BrandMark />
        <span>プロトコル道場</span>
      </a>
      <span class="spacer" />
      <ThemeButton />
    </header>
  );
}
