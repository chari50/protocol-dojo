import { describe, expect, it } from "vitest";
import { href, parseRoute } from "../shell/router";

describe("#import route", () => {
  it("parses a link and the file-only screen", () => {
    expect(parseRoute("#import=1z.abc-_")).toEqual({ name: "import", payload: "1z.abc-_" });
    expect(parseRoute("#import")).toEqual({ name: "import", payload: "" });
    expect(parseRoute(href.import("1j.xyz"))).toEqual({ name: "import", payload: "1j.xyz" });
    expect(parseRoute(href.import())).toEqual({ name: "import", payload: "" });
  });
});
