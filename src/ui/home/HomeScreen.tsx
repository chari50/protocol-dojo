import { units } from "../../content/load";
import { ShareProgress } from "../import/ShareProgress";
import { CueDialog } from "../onboarding/CueDialog";
import { useEvents } from "../shell/log-context";
import { HomeView } from "./HomeView";

/** Home: building cutaway, 次の5分で身につくこと, totals and the 8 themes, all computed from the log. */
export function HomeScreen() {
  const events = useEvents();
  return (
    <>
      <HomeView units={units} events={events} now={new Date()} extra={<ShareProgress />} />
      <CueDialog />
    </>
  );
}
