// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLogStore, type KeyValueStorage, type LogStore } from "../../core/log";
import { LogProvider } from "../shell/log-context";
import { TermPicker } from "./TermPicker";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

let root: HTMLElement;
let store: LogStore;
beforeEach(() => {
  root = document.createElement("div");
  document.body.appendChild(root);
  store = createLogStore({ storage: memoryStorage(), timeZone: () => "Asia/Tokyo" });
});
afterEach(() => {
  render(null, root);
  root.remove();
});

const NAME = "これをワード順と呼びます。";
const mount = (allowTyping = false) =>
  act(() => {
    render(
      <LogProvider store={store}>
        <TermPicker
          termId="T4-WORDORDER-01"
          unitId="1-4"
          choices={["バイト順", "ワード順", "番地"]}
          name={NAME}
          allowTyping={allowTyping}
        />
      </LogProvider>,
      root,
    );
  });
const button = (text: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const live = () => root.querySelector("[aria-live]")?.textContent;

describe("TermPicker", () => {
  it("shows 3 chips; a wrong pick records nothing, the right one adds the term once", () => {
    store.append({ type: "term_added", payload: { term_id: "T2-COV-01", mode: "chip" } });
    mount();
    expect(root.querySelectorAll(".tp-chips button")).toHaveLength(3);
    act(() => button("バイト順").click());
    expect(root.textContent).toContain("ちがいます");
    expect(store.all().filter((e) => e.type === "term_added")).toHaveLength(1);

    act(() => button("ワード順").click());
    const added = store.all().filter((e) => e.type === "term_added");
    expect(added).toHaveLength(2);
    expect(added[1]?.payload).toEqual({ term_id: "T4-WORDORDER-01", mode: "chip" });
    expect(added[1]?.unit_id).toBe("1-4");
    expect(live()).toBe(`${NAME} 用語集に1語追加。全部で 2 語`);
    expect(root.textContent).toContain("用語集に追加");
  });

  it("does not render the name sentence before a pick, nor after a wrong one", () => {
    mount();
    expect(root.textContent).not.toContain(NAME);
    expect(root.querySelector(".tp-name")).toBeNull();
    act(() => button("番地").click());
    expect(root.textContent).toContain("ちがいます");
    expect(root.textContent).not.toContain(NAME);
    act(() => button("ワード順").click());
    expect(root.querySelector(".tp-name")?.textContent).toBe(NAME);
  });

  it("accepts the typed word (full-width / English too) as mode typed", () => {
    mount(true);
    act(() => button("キーボードで入力する").click());
    const input = root.querySelector("input") as HTMLInputElement;
    act(() => {
      input.value = "Word Order";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => (root.querySelector("form") as HTMLFormElement).requestSubmit());
    const added = store.all().filter((e) => e.type === "term_added");
    expect(added.map((e) => e.payload.mode)).toEqual(["typed"]);
    expect(live()).toBe(`${NAME} 用語集に1語追加。全部で 1 語`);
  });

  it("hides typing on coarse pointers and shows the added state for a learned term", () => {
    store.append({ type: "term_added", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } });
    mount(false);
    expect(button("キーボードで入力する")).toBeUndefined();
    expect(root.querySelectorAll(".tp-chips button")).toHaveLength(0);
    expect(root.textContent).toContain("用語集に追加");
    expect(root.textContent).toContain(NAME);
  });
});
