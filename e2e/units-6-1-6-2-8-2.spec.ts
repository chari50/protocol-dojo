import { expect, type Page, test } from "@playwright/test";

/** Units 6-1 (https), 6-2 (outbox) and 8-2 (secret), walked to the end. */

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

async function check(page: Page, noun: string, right: RegExp, wrong: RegExp, fixHas: string) {
  await expect(kicker(page)).toContainText("3 / 4");
  await expect(page.getByText(`誤っている${noun}はどれでしょう？`)).toBeVisible();
  await expect(next(page)).toBeDisabled();
  await page.getByRole("button", { name: "この情報では決められない" }).click();
  await expect(page.locator(".wo-fb")).toContainText("実は、この情報で決められます。質問に");
  await page.getByRole("button", { name: right }).click();
  await expect(page.getByText(`その${noun}は合っています。`, { exact: false })).toBeVisible();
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

async function finish(page: Page, unit: string, termId: string, nextUnit: string) {
  await page.getByRole("button", { name: "今日はここまで" }).click();
  await expect(page).toHaveURL(/#\/$/);
  const log = await events(page);
  expect(log.filter((e) => e.type === "term_added").map((e) => e.payload.term_id)).toEqual([termId]);
  const done = log.filter((e) => e.type === "unit_completed");
  expect(done.map((e) => [e.unit_id, e.payload.next_preview_unit])).toEqual([[unit, nextUnit]]);
}

test.describe("units 6-1, 6-2 and 8-2", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("6-1: a 429 predicted, four replies handled, then the certificate check mistake", async ({ page }) => {
    await page.goto("./#/u/6-1");
    await expect(page.getByText("API から 429 が返りました。この1件はどうなる？")).toBeVisible();
    await predict(page, "受け取られた。もう送らない", "時間をおいて送り直します。");

    await expect(page.getByTestId("hs-request")).toContainText("POST /v1/measurements");
    await expect(page.getByTestId("hs-request")).toContainText('"point_id": "AHU-1.RA-T"');
    // A wrong pick is answered without the right one, and the card stays.
    await page.getByRole("button", { name: "outbox から消し、次の値を送る", exact: true }).click();
    await expect(page.getByTestId("hs-fb")).toContainText("合いません");
    await expect(page.getByTestId("hs-card")).toContainText("200 OK");
    for (const [reply, act, has] of [
      ["200 OK", "受け取られた。outbox から消す", "もう送りません"],
      [
        "401 Unauthorized",
        "outbox に残す。トークンを直すまで、送り直しても通らない",
        "5分ごとに送り直します",
      ],
      ["429 Too Many Requests", "outbox に残し、間をおいて送り直す", "30秒を待って"],
      ["状態コードは返らない", "outbox に残し、間をおいて送り直す", "JSON もトークンも相手に渡っていません"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(page.getByTestId("hs-card")).toContainText(reply);
      await page.getByRole("button", { name: act, exact: true }).click();
      await expect(page.getByTestId("hs-fb")).toContainText(has);
    }
    await expect(page.locator(".pr-done")).toContainText("API");
    await expect(page.getByTestId("scene-count")).toContainText("4 / 4");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(
      page,
      "設定",
      /https:\/\/ で始まる API の住所/,
      /verify_tls: false/,
      "社内の認証局の証明書のファイルを、確かめに使う発行元として指定",
    );
    await term(
      page,
      "ほかのプログラムからの要求を決まった形で受け付け、返事をする窓口を、何と呼ぶでしょう？",
      "HTTPS",
      "API",
    );
    await expect(page.locator(".sf-product")).toContainText("ca_cert");
    await finish(page, "6-1", "T6-API-01", "6-2");
  });

  test("6-2: the count predicted, the line cut and restored, then the overwrite mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/6-2");
    await expect(page.getByText("3点を1分ごとに読み、切れた20分に20回読んだ。outbox は何件？")).toBeVisible();
    await predict(page, "3件", "60件です。");

    const kept = page.getByTestId("ob-kept");
    await expect(kept).toHaveText("0件");
    // The clock moves only while the line is down.
    await expect(page.getByRole("button", { name: "1時間進める" })).toBeDisabled();
    await page.getByRole("button", { name: "回線を切る" }).click();
    await page.getByRole("button", { name: "1時間進める" }).click();
    await expect(kept).toHaveText("12件");
    await expect(page.getByTestId("task-count")).toContainText("1 / 3");
    await expect(page.locator(".ob-rows")).toContainText("12/1 10:10");
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: "回線を戻す" }).click();
    await expect(kept).toHaveText("0件");
    await expect(page.getByTestId("ob-delivered")).toHaveText("12件");
    await page.getByRole("button", { name: "回線を切る" }).click();
    await page.getByRole("button", { name: "4日進める" }).click();
    await expect(kept).toHaveText("864件");
    await expect(page.getByTestId("ob-dropped")).toHaveText("288件");
    await expect(page.locator(".pr-done")).toContainText("outbox");
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await check(
      page,
      "設計",
      /読んだ回ごとに1件ずつ outbox に残します/,
      /次の周期の値で上書きし/,
      "上書きせず",
    );
    await term(
      page,
      "回線が切れても値を失わないよう、送る前に1件ずつゲートウェイの中にためておく所を、何と呼ぶでしょう？",
      "保持期間",
      "outbox",
    );
    await finish(page, "6-2", "T6-OUTBOX-01", "6-3");
  });

  test("6-2: a reload keeps the line and the count", async ({ page }) => {
    await page.goto("./#/u/6-2");
    await predict(page, "わからない", "60件です。");
    await page.getByRole("button", { name: "回線を切る" }).click();
    await page.getByRole("button", { name: "1時間進める" }).click();
    await page.reload();
    await expect(kicker(page)).toContainText("2 / 4");
    await expect(page.getByTestId("ob-kept")).toHaveText("12件");
    await expect(page.getByRole("button", { name: "回線を戻す" })).toBeVisible();
  });

  test("8-2: the token in a file predicted, six lines placed, then the shared-folder mistake", async ({
    page,
  }) => {
    await page.goto("./#/u/8-2");
    await expect(
      page.getByText("共有フォルダのこの設定を開いた人は、このゲートウェイとして API に送れる？"),
    ).toBeVisible();
    await expect(page.getByTestId("sc-file")).toContainText("token: tk_7f3a9c2e");
    await predict(page, "送れない", "送れます。");

    const card = page.getByTestId("sc-card");
    await expect(card).toContainText("base_url: https://ingest.example.com/v1");
    // 「＊＊＊ に書き換える」 fits no line.
    await page
      .getByRole("button", { name: "中身を ＊＊＊ に書き換えて、このファイルに置く", exact: true })
      .click();
    await expect(page.getByTestId("sc-fb")).toContainText("ゲートウェイも中身を読めず");
    const move = "中身はゲートウェイ機の中に置き、ここには環境変数の名前を書く";
    const keep = "秘密ではないので、このまま書いてよい";
    for (const [line, pick, has] of [
      ["base_url: https://ingest.example.com/v1", keep, "秘密ではありません"],
      ["token: tk_7f3a9c2e", move, "token_env: GATEWAY_API_TOKEN"],
      ["verify_tls: true", keep, "6-1"],
      ["base_url: https://gw:tk_7f3a9c2e@", move, "設定の読み込みが誤りになって起動せず"],
      ["ca_cert:", keep, "秘密ではありません"],
      ["password: pa55-word", move, "password_env: GATEWAY_OPCUA_PASSWORD"],
    ] as const) {
      await expect(next(page)).toBeDisabled();
      await expect(card).toContainText(line);
      await page.getByRole("button", { name: pick, exact: true }).click();
      await expect(page.getByTestId("sc-fb")).toContainText(has);
    }
    await expect(page.locator(".pr-done")).toContainText("環境変数");
    await expect(page.getByTestId("sc-secrets")).toContainText("GATEWAY_API_TOKEN=");
    await expect(page.getByTestId("sc-log")).toContainText("***REDACTED***");
    await expect(page.getByTestId("line-count")).toContainText("6 / 6");
    expect(await noHorizontalScroll(page)).toBe(true);
    await next(page).click();
    await check(
      page,
      "設定",
      /token_env: GATEWAY_API_TOKEN のように/,
      /--token abc123/,
      "コマンドの引数に書かず",
    );
    await term(
      page,
      "プログラムを起動するときに、設定ファイルとは別に外から渡す、名前と値の組を、何と呼ぶでしょう？",
      "トークン",
      "環境変数",
    );
    await finish(page, "8-2", "T8-ENVVAR-01", "8-3");
  });
});
