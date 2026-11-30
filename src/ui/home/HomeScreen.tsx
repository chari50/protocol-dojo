import { useCallback, useState } from "preact/hooks";
import { findUnit, units } from "../../content/load";
import { ShareProgress } from "../import/ShareProgress";
import { CueDialog } from "../onboarding/CueDialog";
import { ExtraReview, shouldOfferExtra } from "../review/ExtraReview";
import { useEvents, useLog } from "../shell/log-context";
import { HomeView } from "./HomeView";

/**
 * Home: building cutaway, 次の5分で身につくこと, totals and the 8 themes, all computed
 * from the log. Right after a unit is finished on a day a review is due, おまけ1問
 * comes first (any unit view that returns home after unit_completed gets it).
 */
export function HomeScreen() {
  const log = useLog();
  const events = useEvents();
  const [extra, setExtra] = useState(() => shouldOfferExtra(log.all(), units, new Date(), findUnit));
  const done = useCallback(() => {
    setExtra(false);
    window.scrollTo(0, 0);
  }, []);
  // おまけ comes first; the one-time cue picker (after 1-1) follows on the home.
  if (extra) return <ExtraReview units={units} find={findUnit} onDone={done} />;
  return (
    <>
      <HomeView units={units} events={events} now={new Date()} extra={<ShareProgress />} />
      <CueDialog />
    </>
  );
}
