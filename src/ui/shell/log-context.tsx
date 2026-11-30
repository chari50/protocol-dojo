import { type ComponentChildren, createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { LearnerEvent, LogStore } from "../../core/log";

const LogContext = createContext<LogStore | null>(null);

export function LogProvider({ store, children }: { store: LogStore; children: ComponentChildren }) {
  return <LogContext.Provider value={store}>{children}</LogContext.Provider>;
}

export function useLog(): LogStore {
  const s = useContext(LogContext);
  if (!s) throw new Error("useLog must be used inside <LogProvider>");
  return s;
}

/** All events; the component re-renders whenever the log changes. */
export function useEvents(): readonly LearnerEvent[] {
  const store = useLog();
  const [, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion((v) => v + 1)), [store]);
  return store.all();
}
