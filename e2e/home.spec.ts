import { expect, type Page, test } from "@playwright/test";

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

const FORBIDDEN = /連続|日ぶり|日空い|期限切れ|ストリーク|なぜ学ぶ|学ぶ理由|\d+\s*日(ぶり|連続|間)/;

/** An empty log opens U0 instead of the home; start these tests just after U0. */
const afterU0 = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem("pd.log.v1")) return;
    const ev = (seq: number, type: string) => ({
      schema_v: 1,
      event_id: `u0-${seq}`,
      device_id: "seed",
      seq,
      unit_id: "u0",
      item_id: null,
      variant_id: null,
      content_ver: 1,
      type,
      payload: {},
      device_ts: new Date().toISOString(),
      tz: "Asia/Tokyo",
    });
    localStorage.setItem("pd.log.v1", JSON.stringify([ev(1, "unit_started"), ev(2, "unit_completed")]));
  });

test.describe("home at 320px", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("primary action is in the first viewport, no horizontal scroll", async ({ page }) => {
    await afterU0(page);
    await page.goto("./");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    const primary = page.locator(".home-dock .primary");
    if ((await primary.count()) > 0) {
      await expect(primary).toContainText(/(続き|次)：/);
      await expect(primary).toBeInViewport({ ratio: 1 });
      const box = await primary.boundingBox();
      expect(box && box.height >= 44 && box.width >= 44).toBe(true);
    } else {
      // Only the hidden sample unit exists: a friendly empty state instead.
      await expect(page.getByRole("heading", { name: "単元を準備しています" })).toBeInViewport();
    }
    const quick = page.getByRole("link", { name: "30秒だけ" });
    await expect(quick).toBeInViewport({ ratio: 1 });
    const qb = await quick.boundingBox();
    expect(qb && qb.height >= 44 && qb.width >= 44).toBe(true);
  });

  test("open-segments summary exists, and no streak or day-count text", async ({ page }) => {
    await afterU0(page);
    await page.goto("./");
    await expect(page.locator(".bld .vh")).toHaveText(/^5区間中\d区間開通。/);
    await expect(page.getByText("この数字は増えるだけで、減ることはありません。")).toBeAttached();
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(FORBIDDEN);
  });

  test("no day-count text even after a long break", async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem("pd.log.v1")) return;
      localStorage.setItem(
        "pd.log.v1",
        JSON.stringify([
          {
            schema_v: 1,
            event_id: "old-1",
            device_id: "old",
            seq: 1,
            unit_id: null,
            item_id: null,
            variant_id: null,
            content_ver: null,
            type: "quick_done",
            payload: {},
            device_ts: "2025-01-01T09:00:00.000+09:00",
            tz: "Asia/Tokyo",
          },
        ]),
      );
    });
    await page.goto("./");
    // おかえり comes first (#12), then the home; neither shows a day count.
    await expect(page.getByRole("heading", { name: "おかえりなさい" })).toBeVisible();
    expect(await page.evaluate(() => document.body.innerText)).not.toMatch(FORBIDDEN);
    await page.getByRole("link", { name: /次：/ }).click();
    await page.goto("./#/");
    await expect(page.locator(".bld .vh")).toBeAttached();
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(FORBIDDEN);
  });

  test("the theme list expands", async ({ page }) => {
    await afterU0(page);
    await page.goto("./");
    const more = page.getByRole("button", { name: /残り\d+テーマを見る/ });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(page.getByRole("button", { name: "閉じる" })).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#th-rest")).toBeVisible();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("illustration does not animate", async ({ page }) => {
    await afterU0(page);
    await page.goto("./");
    const names = await page.evaluate(() =>
      [...document.querySelectorAll(".bld-ring, .bld-now, .bld-led")].map(
        (e) => getComputedStyle(e).animationName,
      ),
    );
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).toBe("none");
  });
});

test("a log from before the renumbering continues under the new numbers", async ({ page }) => {
  // Stored by v0.1: old 1-1 (now 1-4) completed, old 1-2 (now 1-5) left at step 2.
  await page.addInitScript(() => {
    if (localStorage.getItem("pd.log.v1")) return;
    const rows: [string, string, Record<string, unknown>][] = [
      ["unit_started", "u0", {}],
      ["unit_completed", "u0", {}],
      ["unit_started", "1-1", {}],
      ["unit_completed", "1-1", { next_preview_unit: "1-2" }],
      ["unit_started", "1-2", {}],
      ["step_entered", "1-2", { step: 2 }],
    ];
    const now = Date.now();
    const log = rows.map(([type, unit_id, payload], i) => ({
      schema_v: 1,
      event_id: `v01-${i}`,
      device_id: "v01",
      seq: i + 1,
      unit_id,
      item_id: null,
      variant_id: null,
      // v0.1 wrote 1 on some events and nothing on others
      content_ver: i % 2 ? 1 : null,
      type,
      payload,
      device_ts: new Date(now - (rows.length - i) * 1000).toISOString(),
      tz: "Asia/Tokyo",
    }));
    localStorage.setItem("pd.log.v1", JSON.stringify(log));
  });
  await page.goto("./");
  await expect(page.locator(".home-dock .primary")).toContainText("続き：1-5");
  // nothing was rewritten in storage
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]"));
  expect(stored.map((e: { unit_id: string }) => e.unit_id)).toContain("1-1");
});
