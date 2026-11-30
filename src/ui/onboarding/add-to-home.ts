/**
 * Whether to show 「ホーム画面に追加」 guidance: only in Safari on an iPhone (or iPod
 * touch), and only when the page is not already running from the home screen.
 * Safari may delete a site's storage after 7 days without a visit; a site added to
 * the home screen keeps it, so the learner log survives.
 */

// Other browsers and in-app browsers on iOS also say "Safari" in their user agent.
const NOT_SAFARI =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave|GSA\/|FBAN|FBAV|Instagram|Line\//;

export function isIphoneSafari(ua: string): boolean {
  if (!/\b(iPhone|iPod)\b/.test(ua)) return false;
  if (!/Version\/[\d.]+.*Safari\//.test(ua)) return false;
  return !NOT_SAFARI.test(ua);
}

export interface BrowserEnv {
  userAgent: string;
  /** navigator.standalone (Safari only): true when opened from the home screen. */
  standalone?: unknown;
  /** matchMedia("(display-mode: standalone)").matches */
  displayModeStandalone?: boolean;
}

export function shouldShowAddToHome(env: BrowserEnv): boolean {
  if (env.standalone === true || env.displayModeStandalone === true) return false;
  return isIphoneSafari(env.userAgent);
}

/** Reads the current browser. Never throws. */
export function currentEnv(): BrowserEnv {
  try {
    const nav = navigator as Navigator & { standalone?: unknown };
    let dm = false;
    try {
      dm = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches;
    } catch {
      dm = false;
    }
    return { userAgent: nav.userAgent ?? "", standalone: nav.standalone, displayModeStandalone: dm };
  } catch {
    return { userAgent: "" };
  }
}
