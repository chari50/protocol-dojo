import type { LogStore } from "../../core/log";
import { GlossaryScreen } from "../glossary/GlossaryScreen";
import { ReviewWordsScreen } from "../glossary/ReviewWordsScreen";
import { HomeScreen } from "../home/HomeScreen";
import { ImportScreen } from "../import/ImportScreen";
import { INTRO_UNIT, IntroScreen } from "../onboarding/IntroScreen";
import { StartScreen } from "../onboarding/StartScreen";
import { ReflectionScreen } from "../reflection/ReflectionScreen";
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
      {route.name === "unit" && route.id !== INTRO_UNIT ? (
        <UnitScreen id={route.id} />
      ) : (
        <div class="app">
          <TopBar />
          <main class="main">
            {route.name === "home" && (
              <StartScreen>
                <HomeScreen />
              </StartScreen>
            )}
            {route.name === "unit" && <IntroScreen />}
            {route.name === "glossary" && <GlossaryScreen />}
            {route.name === "words" && <ReviewWordsScreen />}
            {route.name === "quick" && <QuickScreen />}
            {route.name === "reflect" && <ReflectionScreen />}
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
