import { expect, type Page, test } from "@playwright/test";

const externalRequests = (page: Page) => {
  const seen: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost" && u.protocol !== "data:") seen.push(r.url());
  });
  return seen;
};

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("home opens without requests to other sites", async ({ page }) => {
  const external = externalRequests(page);
  await page.goto("./");
  await expect(page.getByRole("link", { name: "プロトコル道場" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "メイン" })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(external).toEqual([]);
});

test("theme can be switched by hand", async ({ page }) => {
  await page.goto("./");
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.getByRole("button", { name: "表示テーマを切り替え" }).click();
  const after = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(after).not.toBe(before);
});

test("glossary tab is reachable", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("link", { name: "用語集" }).click();
  await expect(page.getByRole("heading", { name: "用語集" })).toBeVisible();
});

test.describe("unit frame", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("sample unit walks through 4 steps and resumes after reload", async ({ page }) => {
    await page.goto("./#/u/sample");
    await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
    await expect(page.getByText("1 / 4")).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "次へ" }).click();
    await expect(page.getByText("2 / 4")).toBeVisible();
    await page.reload();
    await expect(page.getByText("2 / 4")).toBeVisible();
    await page.getByRole("button", { name: "次へ" }).click();
    await page.getByRole("button", { name: "次へ" }).click();
    await expect(page.getByText("4 / 4")).toBeVisible();
    await page.getByRole("button", { name: "完了" }).click();
    await expect(page).toHaveURL(/#\/$/);
  });
});
