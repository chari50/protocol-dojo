// Material Symbols Rounded (Apache-2.0), imported one SVG at a time so only used icons ship.
// To add an icon: import its file here and add it to ICONS.
import arrowForward from "@material-symbols/svg-400/rounded/arrow_forward.svg?raw";
import check from "@material-symbols/svg-400/rounded/check.svg?raw";
import close from "@material-symbols/svg-400/rounded/close.svg?raw";
import contentCopy from "@material-symbols/svg-400/rounded/content_copy.svg?raw";
import contrast from "@material-symbols/svg-400/rounded/contrast.svg?raw";
import devices from "@material-symbols/svg-400/rounded/devices.svg?raw";
import download from "@material-symbols/svg-400/rounded/download.svg?raw";
import home from "@material-symbols/svg-400/rounded/home.svg?raw";
import homeFill from "@material-symbols/svg-400/rounded/home-fill.svg?raw";
import menuBook from "@material-symbols/svg-400/rounded/menu_book.svg?raw";
import menuBookFill from "@material-symbols/svg-400/rounded/menu_book-fill.svg?raw";
import schedule from "@material-symbols/svg-400/rounded/schedule.svg?raw";
import share from "@material-symbols/svg-400/rounded/share.svg?raw";
import uploadFile from "@material-symbols/svg-400/rounded/upload_file.svg?raw";

const ICONS = {
  arrow_forward: arrowForward,
  check,
  close,
  contrast,
  content_copy: contentCopy,
  devices,
  download,
  home,
  "home-fill": homeFill,
  menu_book: menuBook,
  "menu_book-fill": menuBookFill,
  schedule,
  share,
  upload_file: uploadFile,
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
