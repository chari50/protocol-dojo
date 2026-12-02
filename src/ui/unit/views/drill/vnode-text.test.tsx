// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { units } from "../../../../content/load";
import { Icon } from "../../../parts/Icon";
import { getUnitView } from "../../registry";
import { PLAUSIBLE_PRODUCT } from "../plausible-variants";
import { STALE_PRODUCT } from "../stale-variants";
import { renderedLines } from "./vnode-text";
import "../index";

describe("renderedLines", () => {
  it("reads the text of a card, one line per block, without icons", () => {
    const Card = ({ who }: { who: string }) => (
      <p class="x">
        <Icon name="check_circle-fill" />
        <span>{who} は </span>
        <b>uncertain</b> で送ります。
      </p>
    );
    expect(
      renderedLines(
        <div>
          <Card who="製品" />
          <ul>
            <li>1つ目</li>
            <li>2つ目</li>
          </ul>
        </div>,
        document,
      ),
    ).toEqual(["製品 は uncertain で送ります。", "1つ目", "2つ目"]);
    expect(document.body.childNodes).toHaveLength(0);
  });

  it("gives every drill unit with an AfterTerm card its text for the sheet", () => {
    const withCard = units.filter((u) => getUnitView(u.sim)?.sheetAfterTerm);
    expect(withCard.length).toBeGreaterThan(10);
    for (const u of withCard) {
      const card = getUnitView(u.sim)?.sheetAfterTerm?.(u, []);
      expect(card, u.id).toBeTruthy();
      if (card) expect(renderedLines(card, document).length, u.id).toBeGreaterThan(0);
    }
  });

  it("reads the product cards of 5-4 and 5-7 whole", () => {
    const text = (id: string) => {
      const u = units.find((x) => x.id === id);
      const card = u && getUnitView(u.sim)?.sheetAfterTerm?.(u, []);
      return card ? renderedLines(card, document) : [];
    };
    expect(text("5-4")).toEqual([STALE_PRODUCT]);
    expect(text("5-4")[0]).toContain("send_comm_error_quality");
    expect(text("5-7")).toEqual([PLAUSIBLE_PRODUCT]);
    expect(text("5-7")[0]).toContain("/metrics");
  });

  it("reads 8-7's opened review cards (word and definition) above its product card", () => {
    const u = units.find((x) => x.id === "8-7");
    const card = u && getUnitView(u.sim)?.sheetAfterTerm?.(u, []);
    const lines = card ? renderedLines(card, document) : [];
    expect(lines).toHaveLength(7);
    expect(lines[0]).toMatch(/^表と機能コード（3-2「.+」で覚えた語）: 機能コード: /);
    expect(lines[1]).toContain("資料の番号の直し方（3-3");
    expect(lines[1]).toContain(": 要求のアドレス: ");
    expect(lines[6]).toMatch(/^製品の例: /);
  });
});
