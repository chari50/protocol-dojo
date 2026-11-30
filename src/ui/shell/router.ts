import { useEffect, useState } from "preact/hooks";

export type Route =
  | { name: "home" }
  | { name: "unit"; id: string }
  | { name: "glossary" }
  | { name: "words" }
  | { name: "quick" }
  | { name: "reflect" }
  | { name: "import"; payload: string }
  | { name: "notfound"; hash: string };

/** Hash routes: #/ , #/u/<unit id> , #/glossary , #/words (見直すとよい言葉) , #/quick (30秒だけ) , #/reflect (ふりかえり) , #import=<payload> . Unit ids never change once published. */
export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, "");
  if (h === "" || h === "/") return { name: "home" };
  if (h === "/glossary") return { name: "glossary" };
  if (h === "/words") return { name: "words" };
  if (h === "/quick") return { name: "quick" };
  if (h === "/reflect") return { name: "reflect" };
  // #import=<payload> (a link from another device) or #import (choose a file)
  if (h === "import" || h.startsWith("import="))
    return { name: "import", payload: h.slice("import=".length) };
  const m = /^\/u\/([\w-]+)$/.exec(h);
  if (m?.[1]) return { name: "unit", id: m[1] };
  return { name: "notfound", hash: h };
}

export const href = {
  home: () => "#/",
  unit: (id: string) => `#/u/${id}`,
  glossary: () => "#/glossary",
  /** 見直すとよい言葉の1枚 (教える人のための機能). */
  words: () => "#/words",
  quick: () => "#/quick",
  reflect: () => "#/reflect",
  import: (payload = "") => (payload ? `#import=${payload}` : "#import"),
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseRoute(location.hash));
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}
