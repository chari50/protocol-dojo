import type { LogStore } from "../../core/log";
import { GlossaryScreen } from "../glossary/GlossaryScreen";
import { HomeScreen } from "../home/HomeScreen";
import { ImportScreen } from "../import/ImportScreen";
import { QuickScreen } from "../review/QuickScreen";
import { UnitScreen } from "../unit/UnitScreen";
import { BottomTabs } from "./BottomTabs";
import { LogProvider } from "./log-context";
import { href, useRoute } from "./router";
import { TopBar } from "./TopBar";

export function App({ store }: { store: LogStore }) {
  const route = useRoute();
  return (
    <LogProvider store={store}>
      {route.name === "unit" ? (
        <UnitScreen id={route.id} />
      ) : (
        <div class="app">
          <TopBar />
          <main class="main">
            {route.name === "home" && <HomeScreen />}
            {route.name === "glossary" && <GlossaryScreen />}
            {route.name === "quick" && <QuickScreen />}
            {route.name === "import" && <ImportScreen key={route.payload} payload={route.payload} />}
            {route.name === "notfound" && (
              <section class="sheet" style={{ marginTop: 0 }}>
                <h1>ページが見つかりません</h1>
                <p>
                  <a href={href.home()}>ホームに戻る</a>
                </p>
              </section>
            )}
          </main>
          <BottomTabs route={route} />
        </div>
      )}
    </LogProvider>
  );
}
