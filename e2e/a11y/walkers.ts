import { expect, type Page } from "@playwright/test";

/**
 * Per sim view (frontmatter `sim:`), how to bring a step into its "after" state: the
 * learner has acted and the step shows its feedback, so the suite checks that too.
 * A sim without an entry is still checked at every step as it opens.
 * Keep walkers generic to the sim (no unit-specific text), so every unit using it works.
 */
export type Walker = Partial<Record<number, (page: Page) => Promise<void>>>;

const tapUntil = async (page: Page, buttons: string, done: string) => {
  const n = await page.locator(buttons).count();
  for (let i = 0; i < n && (await page.locator(done).count()) === 0; i++) {
    await page.locator(buttons).nth(i).click();
  }
  await expect(page.locator(done).first()).toBeVisible();
};

export const WALKERS: Record<string, Walker> = {
  wordorder: {
    1: async (page) => {
      await page.locator(".wo-opt").first().click();
      await page.getByRole("button", { name: "確信ありで決定" }).click();
      await expect(page.locator(".wo-reveal")).toBeVisible();
    },
    2: async (page) => {
      for (let i = 0; i < 4; i++) {
        if ((await page.getByTestId("verdict").textContent()) === "実測と合う") break;
        await page.getByRole("button", { name: "次の並べ方" }).click();
      }
      await expect(page.getByTestId("verdict")).toHaveText("実測と合う");
    },
    // The answer may be a statement or a whole answer (「誤りはない」 and so on).
    3: (page) => tapUntil(page, ".wo-stmt, .wo-whole .btn", ".wo-fix"),
    4: (page) => pickTerm(page),
  },
  // ---- 入門 units 1-1 to 1-3 (drill steps: 予想・確認・用語 are shared)
  path: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      const taps = page.locator(".p1-tap");
      for (let i = 0; i < (await taps.count()); i++) await taps.nth(i).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  protocols: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Try the choices in turn until each card is matched.
      for (let guard = 0; guard < 40 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const card = await page.getByTestId("pr-card").textContent();
        const picks = page.locator(".pr-pick");
        for (let i = 0; i < (await picks.count()); i++) {
          await picks.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("pr-card").textContent()) !== card) break;
        }
      }
      await expect(page.locator(".pr-done")).toBeVisible();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  bits: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Make each target shown in the controller head (「目標 00 FF」) switch by switch.
      for (let guard = 0; guard < 4; guard++) {
        const head = (await page.locator(".bt-scene .ctl-head .proto").textContent()) ?? "";
        const m = /目標 ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(head);
        if (!m) break;
        const want = Number.parseInt(`${m[1]}${m[2]}`, 16);
        const sw = page.locator("button.bt-sw");
        for (let i = 0; i < 16; i++) {
          const on = (await sw.nth(i).getAttribute("aria-pressed")) === "true";
          const should = Math.floor(want / 2 ** (15 - i)) % 2 === 1;
          if (on !== should) await sw.nth(i).click();
        }
        await expect(page.getByTestId("dec")).toHaveText(String(want));
      }
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- 入門 units 1-4 to 1-6
  register: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // ＋ until the first task (the value at ×0.1) is done, then ×1, then back to ×0.1.
      const count = page.getByTestId("task-count");
      for (let i = 0; i < 40 && !(await count.textContent())?.startsWith("1"); i++)
        await page.getByRole("button", { name: "レジスタの整数を1増やす" }).click();
      await expect(count).toContainText("1 / 3");
      await page.locator(".rg-form").nth(0).click();
      await page.locator(".rg-form").nth(1).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  subnet: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      for (const n of [0, 1]) {
        await page.locator(".sn-prefix .rg-form").nth(n).click();
        await page.locator(".sn-send").click();
      }
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  roles: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Try the choices in turn until every card is sorted.
      for (let guard = 0; guard < 40 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const ask = await page.getByTestId("ro-card").textContent();
        const picks = page.locator(".pr-pick");
        for (let i = 0; i < (await picks.count()); i++) {
          await picks.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("ro-card").textContent()) !== ask) break;
        }
      }
      await expect(page.locator(".pr-done")).toBeVisible();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- テーマ3: Modbus の表と機能コード（3-2）、資料の番号と要求のアドレス（3-3）
  mbtable: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Try the function codes in turn until every card is read.
      for (let guard = 0; guard < 20 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const card = await page.getByTestId("mt-card").textContent();
        const fcs = page.locator(".mb-fc");
        for (let i = 0; i < (await fcs.count()); i++) {
          await fcs.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("mt-card").textContent()) !== card) break;
        }
      }
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  mbaddress: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Work out the request's address from the document line, as the learner would.
      for (let guard = 0; guard < 5 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const line = (await page.getByTestId("ma-doc").textContent()) ?? "";
        const zero = /アドレス (\d+)$/.exec(line);
        const written = /(\d{5,6})$/.exec(line);
        const address = zero ? Number(zero[1]) : Number(written?.[1]?.slice(1)) - 1;
        await page.getByLabel("要求のアドレス").fill(String(address));
        await page.getByRole("button", { name: "読む", exact: true }).click();
        await expect(page.getByTestId("ma-fb")).toContainText("そうです。");
      }
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- theme 8: 8-1 (scenes → cause → stop) and 8-3 (services → read / write)
  incident: {
    1: (page) => predictFirst(page),
    2: (page) => tryPicksUntilDone(page, "in-card"),
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  sort: {
    1: (page) => predictFirst(page),
    2: (page) => tryPicksUntilDone(page, "sv-card"),
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- theme 5: 5-1 quality, 5-2 timestamps
  quality: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Fault buttons first, then the send modes: cut the line, add the quality, cut the sensor.
      const fault = page.locator(".controller .rg-forms").nth(0).locator(".rg-form");
      const mode = page.locator(".controller .rg-forms").nth(1).locator(".rg-form");
      await fault.nth(2).click();
      await mode.nth(1).click();
      await fault.nth(1).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  timestamps: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // ＋ until the cards appear, then try the choices in turn until every card is answered.
      for (let i = 0; i < 6 && (await page.locator(".pr-pick").count()) === 0; i++)
        await page.getByRole("button", { name: "待った時間を増やす" }).click();
      for (let guard = 0; guard < 20 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const ask = await page.getByTestId("ts-card").textContent();
        const picks = page.locator(".pr-pick");
        for (let i = 0; i < (await picks.count()); i++) {
          await picks.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("ts-card").textContent()) !== ask) break;
        }
      }
      await expect(page.locator(".pr-done")).toBeVisible();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- theme 3: 3-1 pointrow (sort the list's cells), 3-4 serial (unit identifier and the line)
  pointrow: {
    1: (page) => predictFirst(page),
    2: (page) => tryPicksUntilDone(page, "pl-card"),
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  serial: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      const read = page.getByRole("button", { name: "読む", exact: true });
      const up = page.getByRole("button", { name: "ユニットIDを1つ上げる" });
      // Read every unit identifier the knob offers, then switch one meter off and read the line.
      for (let i = 0; i < 5; i++) {
        await read.click();
        await up.click();
      }
      await page.locator(".sl-ctl button[aria-pressed]").click();
      await page.getByRole("button", { name: "3台を順に読む" }).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- theme 5: 5-5 diag
  diag: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Try the stages in turn on each scene until every scene is answered.
      for (let guard = 0; guard < 25 && (await page.locator(".pr-done").count()) === 0; guard++) {
        const ask = await page.getByTestId("dg-scene").textContent();
        const picks = page.locator(".dg-picks .pr-pick");
        for (let i = 0; i < (await picks.count()); i++) {
          await picks.nth(i).click();
          if ((await page.locator(".pr-done").count()) > 0) break;
          if ((await page.getByTestId("dg-scene").textContent()) !== ask) break;
        }
      }
      await expect(page.locator(".pr-done")).toBeVisible();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  // ---- theme 6: 6-1 https (replies → what to do), 6-2 outbox (line and clock); 8-2 secret (settings lines)
  https: {
    1: (page) => predictFirst(page),
    2: (page) => tryPicksUntilDone(page, "hs-card"),
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  outbox: {
    1: (page) => predictFirst(page),
    2: async (page) => {
      // Cut the line and wait, restore it, then cut it for longer than the retention.
      const ctl = page.locator(".ob-ctl .rg-form");
      await ctl.nth(0).click();
      await ctl.nth(1).click();
      await ctl.nth(0).click();
      await ctl.nth(0).click();
      await ctl.nth(2).click();
      await expect(page.locator(".nextbar .btn")).toBeEnabled();
    },
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
  secret: {
    1: (page) => predictFirst(page),
    2: (page) => tryPicksUntilDone(page, "sc-card"),
    3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
    4: (page) => pickTerm(page),
  },
};

// ---- 8-7 audit (mark one setting per part, check it, next part; 用語 opens every look-back card)
WALKERS.audit = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    for (let part = 0; part < 3; part++) {
      await page.locator(".au-line").first().click();
      await page.getByRole("button", { name: "この段を確かめる", exact: true }).click();
      const next = page.getByRole("button", { name: "次の段へ", exact: true });
      if (part < 2) await next.click();
    }
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: async (page) => {
    while ((await page.locator(".au-open").count()) > 0) await page.locator(".au-open").first().click();
    await expect(page.locator(".wo-can")).toBeVisible();
  },
};

// ---- theme 4: 4-1 rawvalue, 4-2 scalefind, 4-3 stateval (card by card, .pr-pick buttons)
WALKERS.rawvalue = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "rv-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.scalefind = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "sf-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.stateval = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "st-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 2-4 compare (cards into the 3 × 3 table) and 5-3 timezone (written times onto the graph)
WALKERS.compare = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "cm-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.timezone = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "tz-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 2-5 bulk, 3-5 verify, 3-6 whois (knob + one action button; the done note closes 触る)
WALKERS.bulk = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const more = page.getByRole("button", { name: "1回に読む数を増やす" });
    for (let i = 0; i < 12 && (await page.getByTestId("bk-done").count()) === 0; i++) {
      await page.getByRole("button", { name: "1周読む", exact: true }).click();
      if (await more.isEnabled()) await more.click();
    }
    await expect(page.getByTestId("bk-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.verify = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    for (let i = 0; i < 12 && (await page.getByTestId("vf-done").count()) === 0; i++) {
      await page.getByRole("button", { name: "計器で測る", exact: true }).click();
      const judge = page.getByRole("group", { name: "読んだ値と計器" }).getByRole("button");
      await judge.nth(0).click();
      await judge.nth(1).click();
      await page
        .getByRole("button", { name: /^番地 \d+ を読む$/ })
        .last()
        .click();
      await page.getByRole("button", { name: "次の点を選ぶ" }).click();
    }
    await expect(page.getByTestId("vf-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.whois = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    for (let i = 0; i < 12 && (await page.getByTestId("wh-done").count()) === 0; i++) {
      await page.getByRole("button", { name: "Who-Is を送る", exact: true }).click();
      await page.getByRole("button", { name: /を直接読む$/ }).click();
      await page.getByRole("button", { name: "次の範囲にする" }).click();
    }
    await expect(page.getByTestId("wh-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- theme 7: 7-1 tsdb (where the day is kept, and the range), 7-2 series (card by card)
WALKERS.tsdb = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    // Every task, from the first state (クラウドの DB, 09:00〜10:00): 13:00〜14:00, the
    // latest-value table, then the whole day.
    const tap = async (name: string, times: number) => {
      for (let i = 0; i < times; i++) await page.getByRole("button", { name, exact: true }).click();
    };
    const stores = page.locator(".t7-stores .rg-form");
    await tap("終わりを1時間遅くする", 4);
    await tap("始めを1時間遅くする", 4);
    await stores.nth(1).click();
    await stores.nth(0).click();
    await tap("始めを1時間早くする", 13);
    await tap("終わりを1時間遅くする", 10);
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.series = {
  1: (page) => predictFirst(page),
  2: (page) => tryPicksUntilDone(page, "se-card"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 2-6 readfail (knob + 「1回読む」), 4-5 float32 (four order buttons), 4-6 signed (type buttons + knob)
WALKERS.readfail = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    for (let i = 0; i < 8 && (await page.getByTestId("fl-done").count()) === 0; i++) {
      await page.getByRole("button", { name: "次の様子にする" }).click();
      await page.getByRole("button", { name: "1回読む", exact: true }).click();
    }
    await expect(page.getByTestId("fl-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.float32 = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const orders = page.getByRole("group", { name: "並べ方" }).getByRole("button");
    for (let i = 0; i < (await orders.count()); i++) await orders.nth(i).click();
    await expect(page.getByTestId("fx-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.signed = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const types = page.getByRole("group", { name: "data_type" });
    await types.getByRole("button", { name: "uint16", exact: true }).click();
    await types.getByRole("button", { name: "int16", exact: true }).click();
    for (let i = 0; i < 6 && (await page.getByTestId("sg-done").count()) === 0; i++)
      await page.getByRole("button", { name: "次の回を開く" }).click();
    await expect(page.getByTestId("sg-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 6-3 retry (every reply × way, one tap each), 7-4 retain (every age, one tap each)
const tapAllThenDone = async (page: Page, buttons: string) => {
  const n = await page.locator(buttons).count();
  for (let i = 0; i < n; i++) await page.locator(buttons).nth(i).click();
  await expect(page.locator(".pr-done")).toBeVisible();
};
WALKERS.retry = {
  1: (page) => predictFirst(page),
  2: (page) => tapAllThenDone(page, ".rt-how"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.retain = {
  1: (page) => predictFirst(page),
  2: (page) => tapAllThenDone(page, ".rn-stage .rg-form"),
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 6-4 dedup (where the line breaks, who receives, send), 7-3 late (the clock and the job)
WALKERS.dedup = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    // Every task: [where it breaks, who receives] by position, then send.
    const group = (name: string) => page.getByRole("group", { name }).locator(".rg-form");
    const send = () => page.getByRole("button", { name: "送る", exact: true }).click();
    for (const [cut, recv] of [
      [2, 0],
      [1, 0],
      [2, 1],
      [2, 2],
    ] as const) {
      await group("切れる所").nth(cut).click();
      await group("受け手").nth(recv).click();
      await send();
    }
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.late = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const group = (name: string) => page.getByRole("group", { name }).locator(".rg-form");
    await group("集計の作り").nth(0).click();
    await group("時計").nth(1).click();
    await group("集計の作り").nth(1).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 3-7 uanames (open items of the tree, the language), 3-8 oidtree (item, suffix, Get)
WALKERS.uanames = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const items = page.getByRole("list", { name: "サーバーの木" }).getByRole("button");
    const langs = page.getByRole("group", { name: "頼む言語" }).locator(".rg-form");
    await items.nth(5).click();
    await items.nth(2).click();
    await langs.nth(1).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.oidtree = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    // Every task by position: [tree item, suffix], then Get.
    const items = page.getByRole("list", { name: "UPS-1 の木" }).getByRole("button");
    const suffixes = page.getByRole("group", { name: "番号の後ろに付けるもの" }).locator(".rg-form");
    for (const [item, suffix] of [
      [2, 1],
      [7, 3],
      [7, 1],
      [0, 0],
    ] as const) {
      await items.nth(item).click();
      await suffixes.nth(suffix).click();
      await page.getByRole("button", { name: "Get する", exact: true }).click();
    }
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 2-9 opcsub (queue and sampling knobs), 3-9 bipnet (relays, Who-Is, the direct read)
WALKERS.opcsub = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const knob = (name: string) => page.getByRole("button", { name, exact: true }).click();
    for (let i = 0; i < 3; i++) await knob("キューの大きさを小さくする");
    for (let i = 0; i < 2; i++) await knob("頼むサンプリング間隔を小さくする");
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.bipnet = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const relays = page.getByRole("group", { name: "中継の機器を置く" }).locator(".rg-form");
    const send = () => page.locator(".sl-ctl .btn").nth(0).click();
    await page.locator(".sl-ctl .btn").nth(1).click();
    await send();
    await relays.nth(0).click();
    await send();
    await relays.nth(1).click();
    await send();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 4-7 engunits (point and unit buttons), 4-8 counter (meter, 1時間進める, restart)
WALKERS.engunits = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const points = page.getByRole("group", { name: "見る点" }).getByRole("button");
    const units = () => page.getByRole("group", { name: "points.csv の unit" }).getByRole("button");
    await units().nth(1).click();
    await points.nth(1).click();
    await units().nth(1).click();
    await units().nth(0).click();
    await points.nth(0).click();
    await units().nth(0).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.counter = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const meters = page.getByRole("group", { name: "見る値" }).getByRole("button");
    const hour = () => page.getByRole("button", { name: "1時間進める", exact: true }).click();
    for (let i = 0; i < 3; i++) await hour();
    await meters.nth(1).click();
    for (let i = 0; i < 2; i++) await hour();
    await page.getByRole("button", { name: "再起動をはさんで1時間進める", exact: true }).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 2-7 inform (form × what is lost), 2-8 resub (renewal interval × restart)
WALKERS.inform = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const form = (n: number) =>
      page.getByRole("group", { name: "通知の形" }).getByRole("button").nth(n).click();
    const lose = (n: number) =>
      page.getByRole("group", { name: "途中で消えるもの" }).getByRole("button").nth(n).click();
    await form(0);
    await lose(0);
    await form(1);
    await lose(1);
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.resub = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const renew = (n: number) =>
      page.getByRole("group", { name: "購読し直す間隔" }).getByRole("button").nth(n).click();
    const restart = (n: number) =>
      page.getByRole("group", { name: "制御盤の再起動" }).getByRole("button").nth(n).click();
    await restart(1);
    await renew(1);
    await restart(0);
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

/** Card-by-card 触る (.pr-pick buttons): try the choices in turn until every card is done. */
async function tryPicksUntilDone(page: Page, cardTestId: string) {
  for (let guard = 0; guard < 80 && (await page.locator(".pr-done").count()) === 0; guard++) {
    const ask = await page.getByTestId(cardTestId).textContent();
    const picks = page.locator(".pr-pick");
    for (let i = 0; i < (await picks.count()); i++) {
      await picks.nth(i).click();
      if ((await page.locator(".pr-done").count()) > 0) break;
      if ((await page.getByTestId(cardTestId).textContent()) !== ask) break;
    }
  }
  await expect(page.locator(".pr-done")).toBeVisible();
}

async function predictFirst(page: Page) {
  // 「前提」 pages come before the 問い in some units (2026-12-02).
  const kicker = page.locator(".step-kicker");
  for (let i = 0; i < 6; i++) {
    const before = (await kicker.textContent()) ?? "";
    if (!before.includes("前提")) break;
    await page.locator(".nextbar .btn").click();
    // Wait for the page to change before reading the kicker again.
    await expect(kicker).not.toHaveText(before);
  }
  await page.locator(".wo-opt").first().click();
  await page.getByRole("button", { name: "確信ありで決定" }).click();
  // The answer is not shown here any more: it comes after 触る (答え合わせ).
  await expect(page.locator(".dr-next-touch")).toBeVisible();
}

async function pickTerm(page: Page) {
  // 今日の用語: the card is added as soon as it is shown.
  await expect(page.locator(".tp-added")).toBeVisible();
}

// ---- 5-4 stale (cut the LAN, cut behind, then the stuck check), 5-7 plausible (2 scenes × 2 ways)
WALKERS.stale = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const cut = page.getByRole("group", { name: "切る所" }).locator(".rg-form");
    await cut.nth(1).click();
    await cut.nth(2).click();
    await page.getByRole("group", { name: "同じ値の検査" }).locator(".rg-form").nth(1).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.plausible = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const scenes = page.getByRole("group", { name: "場面" }).locator(".rg-form");
    const hows = page.getByRole("group", { name: "扱い" }).locator(".rg-form");
    for (let s = 0; s < 2; s++) {
      await scenes.nth(s).click();
      for (let h = 0; h < 2; h++) await hows.nth(h).click();
    }
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 5-6 clock (GW-2's clock +4, −4, then fixed), 5-8 statusmap (bits one by one, two at once, OPC UA)
WALKERS.clock = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const offs = page.getByRole("group", { name: "GW-2 の時計" }).locator(".rg-form");
    await offs.nth(4).click();
    await offs.nth(0).click();
    await offs.nth(2).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.statusmap = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const bits = () => page.getByRole("group", { name: "AHU-1 のビット" }).locator(".rg-form");
    for (const i of [0, 1, 0, 1, 2]) await bits().nth(i).click();
    await page.getByRole("group", { name: "機器" }).locator(".rg-form").nth(1).click();
    const ua = page.getByRole("group", { name: "R-1 の StatusCode" }).locator(".rg-form");
    await ua.nth(1).click();
    await ua.nth(2).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 7-7 semtags (name search, markers on the two return points, then discharge on the supply point),
// 8-8 opcsec (None, Basic256Sha256・Sign, SignAndEncrypt, the impostor, then the impostor with None)
WALKERS.semtags = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const search = (n: number) => page.getByRole("group", { name: "探し方" }).locator(".btn").nth(n).click();
    const mark = (point: string, n: number) =>
      page
        .getByRole("group", { name: `${point} の印` })
        .locator(".rg-form")
        .nth(n)
        .click();
    await search(0);
    await mark("AHU-1.RA-T", 0);
    await mark("AC-2.T1", 0);
    await mark("AHU-1.SA-T", 1);
    await search(1);
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.opcsec = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const read = () => page.getByRole("button", { name: "1回読む", exact: true }).click();
    const pick = (group: string, n: number) =>
      page.getByRole("group", { name: group }).locator(".rg-form").nth(n).click();
    await read();
    await pick("暗号の方式", 1);
    await pick("守り方", 0);
    await read();
    await pick("守り方", 1);
    await read();
    await pick("相手", 1);
    await read();
    await pick("暗号の方式", 0);
    await read();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 6-5 schema (add + 1.1, ×10 + 1.1, ×10 + 2.0), 6-6 mqtt (HTTPS, MQTT, MQTT with the screen app subscribed)
WALKERS.schema = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const change = () => page.getByRole("group", { name: "変えること" }).locator(".rg-form");
    const ver = () => page.getByRole("group", { name: "版" }).locator(".rg-form");
    await ver().nth(1).click();
    await change().nth(1).click();
    await ver().nth(2).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.mqtt = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const send = () => page.getByRole("button", { name: "1回送る", exact: true }).click();
    await send();
    await page.getByRole("group", { name: "送り方" }).locator(".rg-form").nth(1).click();
    await send();
    await page.getByRole("group", { name: "画面アプリ" }).locator(".rg-form").nth(1).click();
    await send();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};

// ---- 7-5 aggkind (each point × each way), 7-6 serieskeys (unit, quality, measurement_id)
WALKERS.aggkind = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const points = page.getByRole("group", { name: "見る点" }).getByRole("button");
    const kinds = page.getByRole("group", { name: "出す数" }).getByRole("button");
    for (let p = 0; p < 3; p++) {
      await points.nth(p).click();
      for (let k = 0; k < 3; k++) await kinds.nth(k).click();
    }
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.serieskeys = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const cols = page.getByRole("group", { name: "系列を分ける列に足す" }).getByRole("button");
    for (let i = 0; i < 3; i++) await cols.nth(i).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 8-4 guards (each guard taken off once), 8-5 segment (rule lines added, one inbound tried and taken off)
WALKERS.guards = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const g = page.getByRole("group", { name: "守り（押すと外す・戻す）" }).locator(".rg-form");
    for (const i of [0, 1, 2]) await g.nth(i).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.segment = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const r = page.getByRole("group", { name: "規則の行（押すと足す・外す）" }).locator(".rg-form");
    for (const i of [0, 1, 3, 3]) await r.nth(i).click();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
// ---- 6-7 mqttcut (level 0 before, level 1 after, level 2 after), 8-6 snmpwire (v2c public, v2c changed, v3)
WALKERS.mqttcut = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const run = () => page.getByRole("button", { name: "切って、つなぎ直す", exact: true }).click();
    const level = () => page.getByRole("group", { name: "段階" }).locator(".rg-form");
    await run();
    await level().nth(1).click();
    await page.getByRole("group", { name: "切れる所" }).locator(".rg-form").nth(1).click();
    await run();
    await level().nth(2).click();
    await run();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
WALKERS.snmpwire = {
  1: (page) => predictFirst(page),
  2: async (page) => {
    const copy = () => page.getByRole("button", { name: "Get を写す", exact: true }).click();
    await copy();
    await page.getByRole("group", { name: "合言葉（v2c のとき）" }).locator(".rg-form").nth(1).click();
    await copy();
    await page.getByRole("group", { name: "版" }).locator(".rg-form").nth(1).click();
    await copy();
    await expect(page.locator(".pr-done")).toBeVisible();
  },
  3: (page) => tapUntil(page, ".wo-stmt", ".wo-stmt.is-wrong"),
  4: (page) => pickTerm(page),
};
