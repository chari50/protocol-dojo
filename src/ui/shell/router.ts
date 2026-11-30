import { useEffect, useState } from "preact/hooks";

export type Route =
  | { name: "home" }
  | { name: "unit"; id: string }
  | { name: "glossary" }
  | { name: "notfound"; hash: string };

/** Hash routes: #/ , #/u/<unit id> , #/glossary . Unit ids never change once published. */
export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, "");
  if (h === "" || h === "/") return { name: "home" };
  if (h === "/glossary") return { name: "glossary" };
  const m = /^\/u\/([\w-]+)$/.exec(h);
  if (m?.[1]) return { name: "unit", id: m[1] };
  return { name: "notfound", hash: h };
}

export const href = {
  home: () => "#/",
  unit: (id: string) => `#/u/${id}`,
  glossary: () => "#/glossary",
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
