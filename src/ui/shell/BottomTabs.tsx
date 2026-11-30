import { Icon } from "../parts/Icon";
import { href, type Route } from "./router";

/** Bottom tabs. The glossary entry stays in the same place on every screen that shows tabs. */
export function BottomTabs({ route }: { route: Route }) {
  const onHome = route.name === "home";
  const onGlossary = route.name === "glossary" || route.name === "words";
  return (
    <nav class="tabs" aria-label="メイン">
      <a class="tab" href={href.home()} aria-current={onHome ? "page" : undefined}>
        <Icon name={onHome ? "home-fill" : "home"} />
        ホーム
      </a>
      <a
        class="tab"
        href={href.glossary()}
        data-glossary-target
        aria-current={onGlossary ? "page" : undefined}
      >
        <Icon name={onGlossary ? "menu_book-fill" : "menu_book"} />
        用語集
      </a>
    </nav>
  );
}
