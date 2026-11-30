export type ThemeChoice = "light" | "dark" | "system";
const KEY = "pd.theme.v1";

export function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // storage blocked: the choice lasts for this session only
  }
}

/** The theme currently shown, resolving "system" through the media query. */
export function effectiveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice !== "system") return choice;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Toggle between light and dark, starting from whatever is shown now. */
export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return effectiveTheme(choice) === "dark" ? "light" : "dark";
}
