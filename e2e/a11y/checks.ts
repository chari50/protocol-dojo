import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/*
 * Checks from issue #13. Each returns a list of problems (empty = pass) so a failing
 * test names every offending element at once.
 */

/** Things a learner taps. Inline links and word buttons inside running text are exempt (WCAG 2.5.8). */
const TARGETS =
  "a[href], button, summary, select, textarea, input:not([type=hidden]), label.btn, [role=button], [role=tab]";
/** The main action(s) of a screen: 48px tall, 8px clear of other targets. */
const PRIMARY = ".btn.solid, .home-dock .primary, .nextbar .btn";
/** Bars that stay on screen while the content scrolls under them. */
const FIXED_BARS = ".nextbar, .home-dock, .intro-dock, .tabs, .unitbar, .topbar";
/** What the learner is told to look at: it must never sit under a fixed bar. */
const ATTENTION = "[data-attention], .now, .is-wrong, .wo-compare, mark";

export async function horizontalScroll(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth <= window.innerWidth) return [];
    const wide = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .filter((el) => !el.closest("svg"))
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`);
    return [`scrollWidth ${doc.scrollWidth} > ${window.innerWidth}: ${wide.join(", ")}`];
  });
}

/** axe-core: WCAG 2.2 A/AA rules, failing on serious or critical (contrast is "serious"). */
export async function axe(page: Page): Promise<string[]> {
  // @axe-core/playwright types its own playwright-core copy; the runtime object is the same.
  const r = await new AxeBuilder({
    page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"],
  })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .flatMap((v) =>
      v.nodes
        .slice(0, 4)
        .map((n) => `${v.id}: ${n.target.join(" ")} — ${n.failureSummary?.split("\n")[1] ?? ""}`),
    );
}

export async function tapTargets(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ TARGETS, PRIMARY }) => {
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && !el.closest(".vh, [inert]");
      };
      // A link, or a word button (the dotted words of a unit's text), inside a sentence.
      const inlineLink = (el: Element) =>
        // (a button set to display: inline is laid out, and reported, as inline-block)
        ((el.tagName === "A" && getComputedStyle(el).display === "inline") ||
          (el.tagName === "BUTTON" &&
            el.parentElement?.tagName === "P" &&
            /^inline(-block)?$/.test(getComputedStyle(el).display))) &&
        el.parentElement !== null &&
        [...el.parentElement.childNodes].some((n) => n !== el && n.nodeType === 3 && n.textContent?.trim());
      const label = (el: Element) =>
        `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(" ").join(".")}` : ""} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 20)}"`;
      // A visually hidden input inside a label: the label is the target.
      const all = [...document.querySelectorAll(TARGETS)].filter(
        (el) => visible(el) && !inlineLink(el) && !(el.tagName === "INPUT" && el.closest("label")),
      );
      const out: string[] = [];
      // Content scrolls under a fixed bar; spacing only counts between targets that move together.
      const bar = (el: Element) => el.closest(".nextbar, .home-dock, .intro-dock, .tabs, .unitbar, .topbar");
      for (const el of all) {
        const r = el.getBoundingClientRect();
        const primary = el.matches(PRIMARY);
        const min = primary ? 48 : 44;
        if (r.height < min - 0.5 || r.width < 44 - 0.5)
          out.push(`${label(el)} is ${Math.round(r.width)}×${Math.round(r.height)} (needs ${min}px)`);
        if (!primary) continue;
        for (const o of all) {
          if (o === el || o.contains(el) || el.contains(o) || bar(o) !== bar(el)) continue;
          const q = o.getBoundingClientRect();
          const dx = Math.max(q.left - r.right, r.left - q.right);
          const dy = Math.max(q.top - r.bottom, r.top - q.bottom);
          if (Math.max(dx, dy) < 8 - 0.5)
            out.push(`${label(el)} is ${Math.round(Math.max(dx, dy))}px from ${label(o)} (needs 8px)`);
        }
      }
      return out;
    },
    { TARGETS, PRIMARY },
  );
}

/** Icons have a size, and an icon never wraps onto a line apart from its label. */
export async function icons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const span of document.querySelectorAll<HTMLElement>(".icon")) {
      const svg = span.querySelector("svg");
      if (!svg || span.closest("[hidden], .vh") || getComputedStyle(span).display === "none") continue;
      const host = span.parentElement;
      if (!host || host.getBoundingClientRect().width === 0) continue;
      const r = svg.getBoundingClientRect();
      const name = `${host.tagName.toLowerCase()}.${host.className} "${host.textContent?.trim().slice(0, 20)}"`;
      if (r.width < 1 || r.height < 1) {
        out.push(`icon in ${name} is ${r.width}×${r.height}`);
        continue;
      }
      // An icon stacked above its label on purpose (a column flexbox) is fine.
      const hs = getComputedStyle(host);
      if (hs.display.includes("flex") && hs.flexDirection.startsWith("column")) continue;
      // Otherwise the label next to it (a sibling text node or element) must sit beside it:
      // their boxes overlap vertically, so the icon has not wrapped onto a line of its own.
      const sib = (span.nextSibling ?? span.previousSibling) as Node | null;
      if (!sib?.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(sib);
      const lines = [...range.getClientRects()].filter((q) => q.width > 0);
      if (lines.length === 0) continue;
      const top = Math.min(...lines.map((q) => q.top));
      const bottom = Math.max(...lines.map((q) => q.bottom));
      if (Math.min(bottom, r.bottom) - Math.max(top, r.top) < Math.min(r.height, bottom - top) / 2)
        out.push(`icon in ${name} is on a different line from its label`);
    }
    return out;
  });
}

/**
 * Installs `window.__pdCoveredBy(el)`: the class of the fixed or sticky bar that
 * covers el (empty when none). Call before the first goto.
 */
export async function installHelpers(page: Page): Promise<void> {
  await page.addInitScript((bars) => {
    (window as unknown as { __pdCoveredBy: (el: Element) => string }).__pdCoveredBy = (el) => {
      // A modal dialog sits in the top layer, above every bar.
      if (el.closest("dialog:modal")) return "";
      const r = el.getBoundingClientRect();
      let worst = 0;
      let by = "";
      for (const b of document.querySelectorAll(bars)) {
        if (b.contains(el)) continue;
        const pos = getComputedStyle(b).position;
        if (pos !== "fixed" && pos !== "sticky") continue;
        const q = b.getBoundingClientRect();
        const w = Math.min(r.right, q.right) - Math.max(r.left, q.left);
        const h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
        if (w > 1 && h > 1 && w * h > worst) {
          worst = w * h;
          by = String(b.className);
        }
      }
      return by;
    };
  }, FIXED_BARS);
}

type Win = Window & { __pdCoveredBy: (el: Element) => string };

/**
 * Keyboard focus and the cells the learner is told to look at are never under a
 * fixed bar (WCAG 2.4.11, issue #13). Tabs through the page; scrolls each attention
 * cell into view the way the browser would.
 */
export async function notObscured(page: Page): Promise<string[]> {
  const out: string[] = [];
  // Blurring alone keeps Chromium's sequential focus starting point at the last
  // control a scenario clicked. Focus a non-tabbable sentinel at the very start of the
  // open modal (or the document) so the first Tab lands on the first control.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
    const root = document.querySelector<HTMLElement>("dialog[open]") ?? document.body;
    const s = document.createElement("span");
    s.tabIndex = -1;
    s.dataset.pdFocusStart = "";
    root.prepend(s);
    s.focus({ preventScroll: true });
  });
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const id = `${[...document.querySelectorAll("*")].indexOf(el)}`;
      const by = (window as unknown as Win).__pdCoveredBy(el);
      return { id, by, name: `${el.tagName.toLowerCase()} "${el.textContent?.trim().slice(0, 20)}"` };
    });
    if (!r || seen.has(r.id)) break;
    seen.add(r.id);
    if (r.by) out.push(`focused ${r.name} is under .${r.by}`);
  }
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[data-pd-focus-start]")) el.remove();
  });
  const cells = await page.evaluate(
    ({ ATTENTION, FIXED_BARS }) => {
      const res: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(ATTENTION)) {
        if (el.getBoundingClientRect().height === 0 || el.closest(FIXED_BARS)) continue;
        el.scrollIntoView({ block: "nearest" });
        const by = (window as unknown as Win).__pdCoveredBy(el);
        if (by)
          res.push(`attention cell ${el.className} "${el.textContent?.trim().slice(0, 20)}" is under .${by}`);
      }
      return res;
    },
    { ATTENTION, FIXED_BARS },
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  return [...out, ...cells];
}

/**
 * The main action is in the first viewport. On short screens (under 500px, which
 * includes 200% zoom) the unit's 「次へ」 bar flows with the content instead, so
 * it must not be fixed there.
 */
export async function primaryAction(page: Page, selector: string | undefined): Promise<string[]> {
  return page.evaluate(
    ({ selector }) => {
      const out: string[] = [];
      const short = window.innerHeight < 500;
      for (const bar of document.querySelectorAll<HTMLElement>(".nextbar, .home-dock, .intro-dock")) {
        if (short && ["fixed", "sticky"].includes(getComputedStyle(bar).position))
          out.push(`.${bar.className} is fixed on a ${window.innerHeight}px-high screen`);
      }
      if (!selector) return out;
      window.scrollTo(0, 0);
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return [...out, `no primary action ${selector}`];
      const bar = el.closest(".nextbar, .intro-dock");
      const flows = bar !== null && getComputedStyle(bar).position === "static";
      if (flows) return out;
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth)
        out.push(
          `primary ${selector} is outside the first viewport (${Math.round(r.top)}–${Math.round(r.bottom)} of ${window.innerHeight})`,
        );
      const by = (window as unknown as Win).__pdCoveredBy(el);
      if (by) out.push(`primary ${selector} is under .${by}`);
      return out;
    },
    { selector },
  );
}

/** With reduced motion nothing keeps moving: no running animation or transition longer than 0.01s. */
export async function stillMotion(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const a of document.getAnimations()) {
      const t = a.effect?.getComputedTiming();
      const d = Number(t?.duration ?? 0);
      if (a.playState === "running" && d > 10) {
        const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
        out.push(
          `${a.constructor.name} ${(a as CSSAnimation).animationName ?? ""} on ${target?.tagName.toLowerCase()}.${target?.className} runs ${d}ms`,
        );
      }
    }
    for (const svg of document.querySelectorAll("svg")) {
      if (svg.querySelector("animate, animateTransform, animateMotion") && !svg.animationsPaused())
        out.push(`SVG animation in ${svg.parentElement?.className} is not paused`);
    }
    return out;
  });
}

/** Non-text contrast (3:1): focus ring, and the borders that show a control's shape or state. */
export async function uiContrast(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const rgb = (s: string) => {
      const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return { r: m[0] ?? 0, g: m[1] ?? 0, b: m[2] ?? 0, a: m.length > 3 ? (m[3] ?? 1) : 1 };
    };
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const ratio = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
    };
    /** The opaque colour behind an element (alpha-blended up the tree). */
    const behind = (el: Element | null) => {
      const layers: ReturnType<typeof rgb>[] = [];
      for (let e = el; e; e = e.parentElement) {
        const c = rgb(getComputedStyle(e).backgroundColor);
        if (c.a > 0) layers.push(c);
        if (c.a >= 1) break;
      }
      let acc = rgb(getComputedStyle(document.body).backgroundColor);
      for (const c of layers.reverse()) {
        acc = {
          r: c.r * c.a + acc.r * (1 - c.a),
          g: c.g * c.a + acc.g * (1 - c.a),
          b: c.b * c.a + acc.b * (1 - c.a),
          a: 1,
        };
      }
      return acc;
    };
    const out: string[] = [];
    const bodyBg = behind(document.body);
    const focus = rgb(
      getComputedStyle(document.documentElement)
        .getPropertyValue("--focus")
        .trim()
        .replace(
          /^#(..)(..)(..)$/,
          (_, r, g, b) => `${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)}`,
        ),
    );
    if (ratio(focus, bodyBg) < 3)
      out.push(`focus ring ${ratio(focus, bodyBg).toFixed(2)}:1 on the page background`);
    // Controls whose border is the only thing showing their shape or state.
    for (const el of document.querySelectorAll<HTMLElement>(
      "input:not([type=hidden]):not(.vh), textarea, select, .rb",
    )) {
      const cs = getComputedStyle(el);
      if (el.getBoundingClientRect().width === 0 || parseFloat(cs.borderTopWidth) === 0) continue;
      const bg = behind(el.parentElement);
      const own = rgb(cs.backgroundColor);
      const r = Math.max(ratio(rgb(cs.borderTopColor), bg), own.a > 0 ? ratio(own, bg) : 0);
      if (r < 3) out.push(`${el.tagName.toLowerCase()}.${el.className} border ${r.toFixed(2)}:1`);
    }
    return out;
  });
}
