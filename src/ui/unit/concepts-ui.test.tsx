// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { units } from "../../content/load";
import { createLogStore, type KeyValueStorage, type LogStore, type NewEvent } from "../../core/log";
import { LogProvider } from "../shell/log-context";
import { MentorNote } from "./MentorNote";
import { ReportIssue, reportText } from "./ReportIssue";
import { RequiresChips } from "./RequiresChips";
import { TermPara } from "./TermText";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const u19 = units.find((u) => u.id === "1-9");
const u44 = units.find((u) => u.id === "4-4");
if (!u19 || !u44) throw new Error("1-9 and 4-4 are needed");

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

const mount = (node: preact.ComponentChildren) =>
  act(() => {
    render(<LogProvider store={store}>{node}</LogProvider>, root);
  });
const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

describe("使う言葉 (RequiresChips)", () => {
  it("lists the unit's requires by name, and a chip opens its 前提カード", async () => {
    const opened: string[] = [];
    await mount(<RequiresChips unit={u19} onOpen={(id) => opened.push(id)} />);
    const chips = [...root.querySelectorAll(".req-chip")].map((b) => b.textContent);
    expect(chips).toEqual(["ゲートウェイ", "ブロードキャスト", "デバイスインスタンス", "IPアドレス"]);
    expect(root.textContent).not.toMatch(/NET-BCAST/); // ids never shown

    await click(root.querySelectorAll(".req-chip")[1]);
    expect(opened).toEqual(["NET-BCAST"]);
    const card = root.querySelector(".primer");
    expect(card?.textContent).toContain("同じサブネットの全員に1回で送る");
    expect(card?.querySelector(".primer-fig")?.getAttribute("role")).toBe("img");
    expect(card?.textContent).toContain("現場の言葉");

    // 1-7 teaches ADDR-BACDEV, before 1-9
    await click(root.querySelectorAll(".req-chip")[2]);
    expect(root.querySelector(".primer-where")?.textContent).toContain("この言葉を教える単元: 1-7");
    // closing
    await click(root.querySelector(".primer-close"));
    expect(root.querySelector(".primer")).toBeNull();
  });

  it("marks a word missed in an earlier 確認 with 見直すとよい", async () => {
    store.append({
      type: "check_answer",
      unit_id: "1-9",
      content_ver: u19.content_ver,
      payload: { correct: false, choice_index: 3 },
    });
    await mount(<RequiresChips unit={u19} onOpen={() => {}} />);
    const review = [...root.querySelectorAll(".req-chip.is-review")].map((b) => b.textContent);
    expect(review).toEqual(["デバイスインスタンス見直すとよい"]);
  });

  it("shows nothing for a unit without requires", async () => {
    await mount(<RequiresChips unit={{ id: "1-1", requires: [] }} onOpen={() => {}} />);
    expect(root.innerHTML).toBe("");
  });
});

describe("dotted words (TermPara)", () => {
  it("dots the first required word; tapping it records term_peeked and shows the small card", async () => {
    const sent: Omit<NewEvent, "unit_id">[] = [];
    await mount(
      <TermPara
        text="Who-Is に番号の範囲を付けると、放送が届く機器は減る？"
        unit={u19}
        step="predict"
        emit={(e) => sent.push(e)}
      />,
    );
    const p = root.querySelector("p");
    expect(p?.textContent).toBe("Who-Is に番号の範囲を付けると、放送が届く機器は減る？");
    const tap = root.querySelector(".term-tap");
    expect(tap?.textContent).toBe("放送");
    await click(tap);
    expect(sent).toEqual([{ type: "term_peeked", payload: { concept_id: "NET-BCAST", step: "predict" } }]);
    const card = root.querySelector(".primer.is-compact");
    expect(card?.textContent).toContain("同じサブネットの全員に1回で送る");
    expect(card?.querySelector(".primer-fig")).toBeNull();
  });

  it("names a glossary term in term_peeked when the concept has one", async () => {
    const sent: Omit<NewEvent, "unit_id">[] = [];
    await mount(
      <TermPara
        text="ゲートウェイを現場ネットにつなぎます。"
        unit={u19}
        step="touch"
        emit={(e) => sent.push(e)}
      />,
    );
    await click(root.querySelector(".term-tap"));
    expect(sent[0]?.payload).toEqual({ term_id: "T1-GATEWAY-01", concept_id: "SYS-GW", step: "touch" });
  });
});

describe("教える人のための機能", () => {
  it("「教える人へ」 shows the unit's mentor_note, folded", async () => {
    await mount(<MentorNote note={u19.mentor_note} />);
    const d = root.querySelector("details.mentor");
    expect(d?.hasAttribute("open")).toBe(false);
    expect(d?.querySelector("summary")?.textContent).toBe("教える人へ");
    expect(d?.textContent).toContain("作業届");
  });

  it("every course unit has a mentor_note of 200 characters or fewer", () => {
    for (const u of units.filter((x) => !x.hidden)) {
      expect(u.mentor_note, u.id).toBeTruthy();
      expect([...(u.mentor_note ?? "")].length, u.id).toBeLessThanOrEqual(200);
    }
  });

  it("the report names the unit, content_ver, step, the choices picked and the note", () => {
    store.append({ type: "unit_started", unit_id: "4-4", content_ver: u44.content_ver });
    store.append({
      type: "check_answer",
      unit_id: "4-4",
      content_ver: u44.content_ver,
      payload: { answer: "statement-1", correct: false },
    });
    store.append({
      type: "check_answer",
      unit_id: "4-4",
      content_ver: u44.content_ver,
      payload: { answer: "undecidable", correct: true, fixed: true, choice_index: 4 },
    });
    const text = reportText(u44, store.all(), "  ワード順の説明が気になります ");
    expect(text).toContain(`単元: 4-4 ${u44.title}（content_ver ${u44.content_ver}）`);
    expect(text).toContain("ステップ: 確認");
    expect(text).toContain("2番目「1つ目のレジスタを上位のワードにして");
    expect(text).toContain("5番目「この情報では決められない」");
    expect(text).toContain("気づいたこと: ワード順の説明が気になります");
  });

  it("the report panel opens from the button and shows the text to copy", async () => {
    await mount(<ReportIssue unit={u44} />);
    expect(root.querySelector(".report-panel")).toBeNull();
    await click(root.querySelector(".report-toggle"));
    const text = root.querySelector<HTMLTextAreaElement>(".report-text");
    expect(text?.value).toContain("【プロトコル道場 教材の誤りの報告】");
    expect(text?.value).toContain("選んだ選択肢（上から数えた番号）: なし");
  });
});
