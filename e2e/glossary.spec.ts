import { expect, type Page, test } from "@playwright/test";

/** A learner event exactly as src/core/log/types.ts defines it. */
function termAdded(termId: string, seq: number) {
  return {
    schema_v: 1,
    event_id: `e2e-${termId}`,
    device_id: "e2e-device",
    seq,
    unit_id: "1-1",
    item_id: null,
    variant_id: null,
    content_ver: 1,
    type: "term_added",
    payload: { term_id: termId, mode: "chip" },
    device_ts: `2026-11-30T13:0${seq}:00.000+09:00`,
    tz: "Asia/Tokyo",
  };
}

async function seed(page: Page, termIds: string[]) {
  const events = termIds.map((id, i) => termAdded(id, i + 1));
  await page.addInitScript((log) => {
    if (!localStorage.getItem("pd.log.v1")) localStorage.setItem("pd.log.v1", log);
  }, JSON.stringify(events));
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("empty glossary explains how terms are added", async ({ page }) => {
  await page.goto("./#/glossary");
  await expect(page.getByText("まだ用語がありません。")).toBeVisible();
  await expect(page.getByRole("button", { name: "AIに渡す" })).toHaveCount(0);
});

test("a learned term shows as a card; 「AIに渡す」 copies the Markdown", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    // Force the clipboard path even where the browser offers a share sheet.
    Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
  });
  await seed(page, ["T4-WORDORDER-01"]);
  await page.goto("./#/glossary");

  const card = page.getByRole("article", { name: "ワード順" });
  await expect(card).toBeVisible();
  await expect(card.getByText("AIがよく間違える点")).toBeVisible();
  await expect(card.getByText("AIへの規則")).toBeVisible();
  await expect(card.getByText("Modbus Application Protocol")).toBeHidden();
  await card.getByText("詳しく").click();
  await expect(card.getByText("Modbus Application Protocol")).toBeVisible();

  await page.getByRole("button", { name: "AIに渡す" }).click();
  await expect(page.getByRole("button", { name: /4 型と単位/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /2 読み方/ })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("export-preview")).toContainText("推測せず");
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.getByRole("button", { name: "コピーする" }).click();
  await expect(page.getByText("コピーしました")).toBeVisible();
  const md = await page.evaluate(() => navigator.clipboard.readText());
  expect(md).toContain("### ワード順");
  expect(md).toContain("<!-- T4-WORDORDER-01 v1 -->");
  expect(md).not.toContain("### 変化通知");
  expect(md).toContain("gateway_ts = read_ts = sampled_ts");
});

test("uses the share sheet when the browser has one", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __shared?: ShareData };
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        w.__shared = data;
      },
    });
  });
  await seed(page, ["T4-WORDORDER-01", "T2-COV-01"]);
  await page.goto("./#/glossary");
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "AIに渡す" }).click();
  await page.getByRole("button", { name: "共有する" }).click();
  await expect(page.getByText("共有しました")).toBeVisible();
  const text = await page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared?.text);
  expect(text).toContain("### ワード順");
  expect(text).toContain("### 変化通知");
});

test("tap targets on the glossary are at least 44px", async ({ page }) => {
  await seed(page, ["T4-WORDORDER-01"]);
  await page.goto("./#/glossary");
  await page.getByRole("button", { name: "AIに渡す" }).click();
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".gl button, .gl summary")]
      .filter((el) => el.getBoundingClientRect().height < 44)
      .map((el) => el.textContent),
  );
  expect(small).toEqual([]);
});
