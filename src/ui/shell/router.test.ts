import { describe, expect, it } from "vitest";
import { href, parseRoute } from "./router";

describe("routes", () => {
  it("parses the three screens", () => {
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("#/")).toEqual({ name: "home" });
    expect(parseRoute("#/glossary")).toEqual({ name: "glossary" });
    expect(parseRoute("#/words")).toEqual({ name: "words" });
    expect(parseRoute(href.quick())).toEqual({ name: "quick" });
    expect(parseRoute(href.unit("1-1"))).toEqual({ name: "unit", id: "1-1" });
    expect(parseRoute("#/nope")).toEqual({ name: "notfound", hash: "/nope" });
  });
});
