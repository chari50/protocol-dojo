// Material Symbols Rounded (Apache-2.0), imported one SVG at a time so only used icons ship.
// To add an icon: import its file here and add it to ICONS.

import add from "@material-symbols/svg-400/rounded/add.svg?raw";
import arrowForward from "@material-symbols/svg-400/rounded/arrow_forward.svg?raw";
import cancel from "@material-symbols/svg-400/rounded/cancel.svg?raw";
import check from "@material-symbols/svg-400/rounded/check.svg?raw";
import checkCircleFill from "@material-symbols/svg-400/rounded/check_circle-fill.svg?raw";
import close from "@material-symbols/svg-400/rounded/close.svg?raw";
import cloud from "@material-symbols/svg-400/rounded/cloud.svg?raw";
import contrast from "@material-symbols/svg-400/rounded/contrast.svg?raw";
import help from "@material-symbols/svg-400/rounded/help.svg?raw";
import home from "@material-symbols/svg-400/rounded/home.svg?raw";
import homeFill from "@material-symbols/svg-400/rounded/home-fill.svg?raw";
import howToVoteFill from "@material-symbols/svg-400/rounded/how_to_vote-fill.svg?raw";
import info from "@material-symbols/svg-400/rounded/info.svg?raw";
import menuBook from "@material-symbols/svg-400/rounded/menu_book.svg?raw";
import menuBookFill from "@material-symbols/svg-400/rounded/menu_book-fill.svg?raw";
import playlistAdd from "@material-symbols/svg-400/rounded/playlist_add.svg?raw";
import priorityHigh from "@material-symbols/svg-400/rounded/priority_high.svg?raw";
import remove from "@material-symbols/svg-400/rounded/remove.svg?raw";
import schedule from "@material-symbols/svg-400/rounded/schedule.svg?raw";
import smartToy from "@material-symbols/svg-400/rounded/smart_toy.svg?raw";
import wbTwilight from "@material-symbols/svg-400/rounded/wb_twilight.svg?raw";

const ICONS = {
  arrow_forward: arrowForward,
  close,
  contrast,
  home,
  "home-fill": homeFill,
  menu_book: menuBook,
  "menu_book-fill": menuBookFill,
  schedule,
  // 1-1 (word order)
  add,
  cancel,
  check,
  "check_circle-fill": checkCircleFill,
  cloud,
  help,
  "how_to_vote-fill": howToVoteFill,
  info,
  playlist_add: playlistAdd,
  priority_high: priorityHigh,
  remove,
  smart_toy: smartToy,
  wb_twilight: wbTwilight,
} as const;

export type IconName = keyof typeof ICONS;

const prepared = new Map<string, string>();
function svgFor(name: IconName): string {
  let s = prepared.get(name);
  if (!s) {
    s = ICONS[name]
      .replace("<svg ", '<svg fill="currentColor" focusable="false" ')
      .replace(/width="48" height="48"/, 'width="1em" height="1em"');
    prepared.set(name, s);
  }
  return s;
}

/** Decorative icon. Always pair it with visible text or an aria-label on the parent. */
export function Icon({ name, size, class: cls }: { name: IconName; size?: number; class?: string }) {
  return (
    <span
      class={`icon${cls ? ` ${cls}` : ""}`}
      aria-hidden="true"
      style={size ? { fontSize: `${size}px` } : undefined}
      dangerouslySetInnerHTML={{ __html: svgFor(name) }}
    />
  );
}
