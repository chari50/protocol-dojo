import { useCallback, useState } from "preact/hooks";
import { findUnit, units } from "../../content/load";
import { nextStep } from "../../core/progress/next-step";
import { ShareProgress } from "../import/ShareProgress";
import { CueDialog } from "../onboarding/CueDialog";
import { HomeCards } from "../reflection/HomeCards";
import { unitQuestion } from "../reflection/recap";
import { WelcomeBack } from "../reflection/WelcomeBack";
import { ExtraReview, shouldOfferExtra } from "../review/ExtraReview";
import { useEvents, useLog } from "../shell/log-context";
import { HomeView } from "./HomeView";

/**
 * Home: building cutaway, 次の5分で身につくこと, totals and the 8 themes, all computed
 * from the log. Opening it after 3 or more local days shows おかえり first. Right after
 * a unit is finished on a day a review is due, おまけ1問 comes first (any unit view that
 * returns home after unit_completed gets it).
 */
export function HomeScreen() {
  const log = useLog();
  const events = useEvents();
  // Decided when the home opens: answering inside these screens must not swap them away.
  const [welcome, setWelcome] = useState(
    () => nextStep(log.all(), units, new Date()).kind === "welcome_back",
  );
  const [extra, setExtra] = useState(() => shouldOfferExtra(log.all(), units, new Date(), findUnit));
  const back = useCallback(() => {
    setWelcome(false);
    setExtra(false);
    window.scrollTo(0, 0);
  }, []);
  if (welcome) return <WelcomeBack units={units} find={findUnit} onClose={back} />;
  // おまけ comes first; the one-time cue picker (after the first unit) follows on the home.
  if (extra) return <ExtraReview units={units} find={findUnit} onDone={back} />;

  const now = new Date();
  const step = nextStep(events, units, now);
  const inner = step.kind === "welcome_back" ? step.then : step;
  const recap = inner.kind === "resume" ? unitQuestion(inner.unit, events) : null;
  return (
    <>
      <HomeView
        units={units}
        events={events}
        now={now}
        recap={recap}
        cards={<HomeCards units={units} allDone={inner.kind === "weekly_ai_error"} />}
        extra={<ShareProgress />}
      />
      <CueDialog />
    </>
  );
}
