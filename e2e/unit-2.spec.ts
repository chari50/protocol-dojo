import { expect, type Page, test } from "@playwright/test";

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function predict(page: Page, answer: string) {
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: answer, exact: true }).click();
  await page.getByRole("button", { name: "確信ありで決定" }).click();
  await expect(page.locator(".wo-reveal")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

async function check(page: Page, right: RegExp, wrong: RegExp, noun = "説明") {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText(`誤っている${noun}はどれでしょう？`)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText(`その${noun}は合っています。`, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
}

async function term(page: Page, unitId: string, termId: string, wrong: string, word: string) {
  await expect(kicker(page)).toContainText("4 / 4");
  await expect(page.getByText("クラウドへ送るデータ")).toBeVisible();
  await page.getByRole("button", { name: wrong, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.getByText("用語集に追加")).toBeVisible();
  await expect(page.getByText("誤りを指摘できます。", { exact: false })).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  const log = await events(page);
  expect(log.find((e) => e.type === "term_added")?.payload.term_id).toBe(termId);
  expect(log.some((e) => e.type === "prediction" && e.unit_id === unitId)).toBe(true);
  expect(log.some((e) => e.type === "check_answer" && e.payload.fixed === true)).toBe(true);
  await page.getByRole("button", { name: "今日はここまで" }).click();
  await expect(page).toHaveURL(/#\/$/);
  return (await events(page)).find((e) => e.type === "unit_completed" && e.unit_id === unitId);
}

test.describe("units 2-1〜2-3 (still)", () => {
  test.use({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce" });

  test("2-1 polling: a short peak is missed at 60 s and seen at 30 s", async ({ page }) => {
    await page.goto("./#/u/2-1");
    // {interval} comes from the engine: longer than the peak, and missing it.
    await expect(page.locator(".wo-q").first()).toHaveText(
      "60秒ごとに読むと、20秒続いた温度の山は記録に残る？",
    );
    await predict(page, "読む時刻しだいで、残らない");

    // Reduced motion: the whole record is shown at once and nothing plays.
    await expect(page.locator(".tl")).toHaveAttribute("data-playing", "false");
    await expect(page.getByRole("button", { name: "再生" })).toHaveCount(0);
    await expect(page.getByTestId("lcd-value")).toHaveText("60");
    await expect(page.locator('.rd-tried tr[data-knob="60"]')).toContainText("見えない");
    await expect(page.locator('.rd-tried tr[data-knob="60"]')).toContainText("18,000回");
    await expect(next(page)).toBeDisabled();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByRole("button", { name: "読む間隔を下げる" }).click();
    await expect(page.getByTestId("lcd-value")).toHaveText("30");
    await expect(page.locator('.rd-tried tr[data-knob="30"]')).toContainText("見えた");
    await expect(next(page)).toBeEnabled();
    await next(page).click();

    await check(page, /決まった間隔で読みに行きます/, /60秒間隔で読めば、20秒続いた/);
    await expect(page.getByText("間隔を短くするほど増えます", { exact: false })).toBeVisible();
    await next(page).click();
    const done = await term(page, "2-1", "T2-POLLING-01", "変化通知", "ポーリング");
    expect(done?.payload.next_preview_unit).toBe("2-2");
  });

  test("2-2 COV: read the device's increment, guess each change, then see the result", async ({ page }) => {
    await page.goto("./#/u/2-2");
    await predict(page, "ある");
    // The increment is the device's setting: shown, never turned.
    await expect(page.locator(".rd-touch .lcd")).toContainText("COV_Increment 0.3℃（設定）");
    await expect(page.getByText("ゲートウェイからは変えません", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: /変化の幅/ })).toHaveCount(0);
    await expect(next(page)).toBeDisabled();
    const guesses: [string, RegExp][] = [
      ["届かない", /届きません。差 0\.2℃ は、幅 0\.3℃ より小さい/],
      ["届く", /届きます。差 0\.3℃ が、幅 0\.3℃ 以上/],
      ["届く", /届きません。差 1\.4℃ は幅以上ですが、購読の期限（480秒）が切れている/],
    ];
    for (const [i, [guess, result]] of guesses.entries()) {
      await expect(page.getByTestId("guess")).toContainText(`変化${i + 1}`);
      // Nothing from this change on is shown before the guess.
      await expect(page.locator(".tl-span.danger")).toHaveCount(0);
      await page.getByTestId("guess").getByRole("button", { name: guess, exact: true }).click();
      await expect(page.getByTestId("guess")).toContainText(result);
      if (i < 2) {
        await expect(next(page)).toBeDisabled();
        await page.getByRole("button", { name: "次の変化" }).click();
      }
    }
    await expect(page.locator(".tl-span.danger")).toContainText("購読切れ");
    await expect(page.locator('.rd-tried tr[data-knob="2"]')).toContainText("予想と違う");
    await expect(page.locator('.rd-tried tr[data-knob="0"]')).toContainText("予想どおり");
    await expect(next(page)).toBeEnabled();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await check(page, /SubscribeCOV で購読し、期限の前に/, /0\.3℃ 上がった変化も/);
    await expect(page.locator(".wo-stmt.is-wrong mark")).toHaveCount(3);
    await next(page).click();
    // Trap is no longer offered as a chip here (it comes in 2-3).
    await expect(page.getByRole("button", { name: "Trap", exact: true })).toHaveCount(0);
    const done = await term(page, "2-2", "T2-COV-01", "ポーリング", "変化通知");
    expect(done?.payload.next_preview_unit).toBe("2-3");
  });

  test("2-3 Trap: a lost trap is noticed only by polling often enough", async ({ page }) => {
    await page.goto("./#/u/2-3");
    await predict(page, "気づけない");
    await expect(page.getByText("1つの通知が消えます", { exact: false })).toBeVisible();
    await expect(page.locator('.rd-tried tr[data-knob="0"]')).toContainText("気づけない");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "ポーリングの間隔を上げる" }).click();
    await expect(page.locator('.rd-tried tr[data-knob="300"]')).toContainText("気づけない");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "ポーリングの間隔を上げる" }).click();
    await expect(page.locator('.rd-tried tr[data-knob="60"]')).toContainText("55秒後に気づく");
    await expect(next(page)).toBeEnabled();
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();

    await check(page, /ゲートウェイで受け取るように設定します/, /5分ごとの状態の読み取りは止めます/, "設計");
    await expect(page.locator(".wo-fix")).toContainText("sysUpTime、RFC 3418");
    await expect(page.locator(".wo-fix")).toContainText("RFC 3416 §4.2.7");
    await next(page).click();
    const done = await term(page, "2-3", "T2-TRAP-01", "変化通知", "Trap");
    expect(done?.payload.next_preview_unit).toBeUndefined();
  });
});

test.describe("timeline keyboard", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("pause, step and play with the keyboard", async ({ page }) => {
    await page.goto("./#/u/2-1");
    await predict(page, "わからない");
    const tl = page.locator(".tl");
    await expect(tl).toHaveAttribute("data-playing", "true");

    // Pause from the keyboard: focus the button and press Enter.
    await page.getByRole("button", { name: "一時停止" }).focus();
    await page.keyboard.press("Enter");
    await expect(tl).toHaveAttribute("data-playing", "false");
    await expect(page.getByRole("button", { name: "再生" })).toBeFocused();
    const frame = Number(await tl.getAttribute("data-frame"));

    // Step with the arrow keys on the chart.
    const chart = page.getByRole("slider");
    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(tl).toHaveAttribute("data-frame", String(frame + 1));
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(tl).toHaveAttribute("data-frame", String(Math.max(0, frame - 1)));
    await page.keyboard.press("Home");
    await expect(tl).toHaveAttribute("data-frame", "0");
    await expect(page.getByTestId("tl-time")).toHaveText("0秒 / 10分");
    await page.keyboard.press("End");
    await expect(page.getByTestId("tl-time")).toHaveText("10分 / 10分");

    // The step buttons work from the keyboard too.
    await page.getByRole("button", { name: "1コマ戻る" }).focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("tl-time")).not.toHaveText("10分 / 10分");

    // Space on the chart plays again; the knob restarts the record.
    await chart.focus();
    await page.keyboard.press("Space");
    await expect(tl).toHaveAttribute("data-playing", "true");
    await page.keyboard.press("Space");
    await expect(tl).toHaveAttribute("data-playing", "false");
    await page.getByRole("button", { name: "読む間隔を下げる" }).click();
    await expect(tl).toHaveAttribute("data-playing", "true");
    await expect(tl).toHaveAttribute("data-playing", "false", { timeout: 15_000 });
    await expect(tl).toHaveAttribute("data-frame", (await tl.getAttribute("data-last")) ?? "");
  });
});
