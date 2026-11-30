import { expect, type Page, test } from "@playwright/test";

/** Theme 8 units 8-1 (incident) and 8-3 (sort), walked to the end. */

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

type Ev = { type: string; unit_id: string | null; payload: Record<string, unknown> };
const events = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("pd.log.v1") ?? "[]") as Ev[]);

const next = (page: Page) => page.getByRole("button", { name: "次へ", exact: true });
const kicker = (page: Page) => page.locator(".step-kicker");

async function predict(page: Page, option: string, answerHas: string) {
  await expect(kicker(page)).toContainText("1 / 4");
  await expect(page.getByText("この5分で学ぶこと")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: option, exact: true }).click();
  await page.getByRole("button", { name: "たぶんで決定" }).click();
  await expect(page.locator(".wo-reveal")).toContainText(answerHas);
  await next(page).click();
  await expect(kicker(page)).toContainText("2 / 4");
}

async function check(page: Page, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText("誤っている手順はどれでしょう？")).toBeVisible();
  await expect(next(page)).toBeDisabled();
  // 「この情報では決められない」 is not the answer: the reply points at the premise in the question.
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText("その手順は合っています。", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: wrong }).click();
  await expect(page.getByText("正しい指示", { exact: true })).toBeVisible();
  await expect(page.locator(".wo-stmt.is-wrong .new").first()).toContainText(fixHas);
  expect(await noHorizontalScroll(page)).toBe(true);
  await next(page).click();
  await expect(kicker(page)).toContainText("4 / 4");
}

async function term(page: Page, question: string, wrongWord: string, word: string) {
  await expect(page.locator(".wo-name")).toHaveText(question);
  await expect(page.locator(".tp-name")).toHaveCount(0);
  await page.getByRole("button", { name: wrongWord, exact: true }).click();
  await expect(page.getByText("ちがいます", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: word, exact: true }).click();
  await expect(page.locator(".tp-added")).toBeVisible();
  await expect(page.locator(".tp-name")).toContainText(`これを${word}と呼びます。`);
  await expect(page.locator(".sf-product")).toContainText("facility-point-gateway");
  expect(await noHorizontalScroll(page)).toBe(true);
}

test.describe("units 8-1 and 8-3", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("8-1: the load share, three scenes joined to cause and stop, and the 確認", async ({ page }) => {
    await page.goto("./#/u/8-1");
    await expect(page.getByText("1回0.2秒かかる問い合わせが2秒に5回。答える時間は何割？")).toBeVisible();
    await predict(page, "10割を超える", "5割です。");

    // Scene 1: a wrong cause is answered without giving the right one, then the right one.
    await expect(page.getByTestId("in-card")).toContainText("60秒から 2秒に縮めました");
    await page.getByRole("button", { name: "書き込みで、機器の設定が変わった", exact: true }).click();
    await expect(page.getByTestId("in-fb")).toContainText("合いません");
    // A choice that fits no scene, so the last scene is not found by elimination.
    await page.getByRole("button", { name: "ゲートウェイの時計がずれた", exact: true }).click();
    await expect(page.getByTestId("in-fb")).toContainText("合いません");
    await expect(page.getByTestId("in-card")).toContainText("原因は？");
    for (const [scene, cause, stop, has] of [
      [
        "60秒から 2秒に縮めました",
        "問い合わせの回数が、制御盤の答えられる量を使い切った",
        "読む間隔と点数を、管理者・監視メーカーと決める",
        "相手と決めた値を守ります",
      ],
      [
        "を5分ごとに送りました",
        "放送が、ネットワークの全部の機器に届き、一度に返事が返った",
        "機器を探す放送は、試運転で、管理者と決めた時間に送る",
        "放送を送らずに読みます",
      ],
      [
        "AHU-1 の設定温度に書き込みました",
        "書き込みで、機器の設定が変わった",
        "書き込みの機能を持たない、読み取り専用の作りにする",
        "誤って送ることもありません",
      ],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("in-card")).toContainText(scene);
      await page.getByRole("button", { name: cause, exact: true }).click();
      await expect(page.getByTestId("in-fb")).toContainText("そうです。");
      await expect(page.getByTestId("in-card")).toContainText("止め方は？");
      await page.getByRole("button", { name: stop, exact: true }).click();
      await expect(page.getByTestId("in-fb")).toContainText(has);
    }
    await expect(page.locator(".pr-done")).toContainText("影響範囲");
    await expect(page.getByTestId("scene-count")).toContainText("3 / 3");
    await expect(page.locator('.nc-list li[data-stop="load"] .tx')).toContainText("止め方:");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      /管理者と決めたポイントリストの点/,
      /監視メーカーと相談せずに/,
      "読む間隔と点数は、管理者・監視メーカーと相談して",
    );
    await term(
      page,
      "ゲートウェイの通信で、遅れたり止まったりするおそれのある機器や仕組みの広がりを、何と呼ぶでしょう？",
      "読む負荷",
      "影響範囲",
    );
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([
      "T8-IMPACT-01",
    ]);
    const done = log.filter((e) => e.type === "unit_completed");
    expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([["8-1", "8-2"]]);
  });

  test("8-3: nine services sorted by name, what they do shown after a pick, then the function code 23 mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/8-3");
    await expect(page.getByText("OPC UA の Callは、相手の機器の値や動きを変える？")).toBeVisible();
    await predict(page, "変えない（読むだけ）", "変えることがあります。");

    const sides: [string, "読む" | "書く・相手を動かす"][] = [
      ["Read Holding Registers", "読む"],
      ["Read/Write Multiple registers", "書く・相手を動かす"],
      ["Call", "書く・相手を動かす"],
      ["GetRequest", "読む"],
      ["Read", "読む"],
      ["Mask Write Register", "書く・相手を動かす"],
      ["SetRequest", "書く・相手を動かす"],
      ["ReadProperty", "読む"],
      ["AddNodes", "書く・相手を動かす"],
    ];
    const card = page.getByTestId("sv-card");
    for (const [i, [name, side]] of sides.entries()) {
      await expect(next(page)).toBeDisabled();
      await expect(card.locator("b")).toContainText(name);
      // The card shows the name only; what it does comes after a pick.
      await expect(card).toContainText("選ぶと出ます");
      if (i === 1) {
        // The name has Read in it, but it writes: 「読む」 is answered, the card stays and shows what it does.
        await expect(card).not.toContainText("読み出しと書き込みを1つずつ");
        await page.getByRole("button", { name: "読む", exact: true }).click();
        await expect(page.getByTestId("sv-fb")).toContainText("選び直します");
        await expect(card.locator("b")).toContainText(name);
        await expect(card).toContainText("読み出しと書き込みを1つずつ");
      }
      await page.getByRole("button", { name: side, exact: true }).click();
      await expect(page.getByTestId("sv-fb")).toContainText("そうです。");
      await expect(page.getByTestId("sv-fb")).toContainText("何をするか:");
      if (i === 1) await expect(page.getByTestId("sv-fb")).toContainText("書き込みが先");
    }
    await expect(page.locator(".pr-done")).toContainText("書き込みサービス");
    await expect(page.getByTestId("sort-count")).toContainText("9 / 9");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      /機能コード 03（Read Holding Registers）で読みます/,
      /名前に Read が入っているので/,
      "読み出しの前に、指定したレジスタへ書き込みます",
    );
    await term(
      page,
      "相手の機器の値や設定を変えたり、機能を動かしたりするやりとりを、まとめて何と呼ぶでしょう？",
      "機能コード",
      "書き込みサービス",
    );
    await expect(page.locator(".sf-product")).toContainText("check_no_bacnet_writes.sh");
    await page.getByRole("button", { name: "今日はここまで" }).click();
    await expect(page).toHaveURL(/#\/$/);

    const log = await events(page);
    expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual(["T8-WRITE-01"]);
    expect(log.filter((e) => e.type === "check_answer" && e.payload.fixed === true)).toHaveLength(1);
  });

  test("8-3: a reload mid-sort keeps the sorted cards", async ({ page }) => {
    await page.goto("./#/u/8-3");
    await predict(page, "わからない", "変えることがあります。");
    await page.getByRole("button", { name: "読む", exact: true }).click();
    await page.getByRole("button", { name: "書く・相手を動かす", exact: true }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("sort-count")).toContainText("2 / 9");
    await expect(page.getByTestId("sv-card").locator("b")).toContainText("Call");
  });
});
