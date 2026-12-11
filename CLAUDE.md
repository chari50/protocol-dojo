# CLAUDE.md — protocol-dojo（プロトコル道場）

1回5分の単元で、設備プロトコル → クラウドの流れを学ぶ静的 Web アプリ。Vite + TypeScript + Preact、GitHub Pages。仕様は Issue #1、チケットは #2〜#13。

## コマンド

```bash
npm ci
npm run check   # tsc + biome + no-hex + vitest
npm run e2e     # build + preview + Playwright（chromium）
```

PR を出す前に `npm run check` と `npm run e2e` を通すこと。

## 守ること

- **保存するのは学習記録のイベントだけ**（`src/core/log`）。進み具合・復習期日・習熟・累計は保存せず、毎回イベントから計算する。イベント型は足してよいが、名前を変えたり消したりしない。
- **正解の数値は `src/engine` の純関数から出す。** 教材に計算結果を手書きしない。新しい計算には `src/engine/vectors.ts` にテストベクタを足す。
- **1単元 = `content/units/<id>.md` 1ファイル。** frontmatter は `src/content/schema.ts` の zod スキーマ。本文は「前提」（任意・何ページでも）のあとに「問い・触る・確認・用語」。前提は、問いの判断に要ることを先に教えるページで、サクサク進めて必要なことが学べるならページを増やしてよい（2026-12-02 kengo）。
- **単元の種類ごとの画面は `src/ui/unit/views/` に置き、`registerUnitView(sim, {Stage, Step})` で登録する。** 単元画面の枠（`UnitFrame`）は直さずに差し込む。
- **色は `src/ui/theme/tokens.css` だけに書く。** ほかの CSS・TSX では `var(--token)` を使う（`scripts/check-no-hex.mjs` が検査）。
- **外部サイトへの通信をしない。** フォントとアイコンは同梱。学習記録は端末の外に送らない。
- アイコンは Material Symbols Rounded の SVG を `src/ui/parts/Icon.tsx` に1つずつ足す。新しい素材を使ったら `THIRD_PARTY_NOTICES.md` に名前・版・ライセンス・URL を書く。

## 文言のきまり（ユーザーの指示）

- です・ます調。硬い言い方・比喩の混ざった言い方を避ける。
- 名前は「プロトコル道場」。テーマ1は「全体像」。単元は「1-1」のように番号で呼ぶ（「ユニット」「旅」は使わない）。
- AIの回答の誤りは「行」「文」と呼ばない。問題ごとに「誤っている説明／手順／対応／設定」（frontmatter の `claim_noun`）。
- 単元の冒頭は「この5分で学ぶこと」、ホームは「次の5分で身につくこと」「到達の目安」。「なぜ学ぶか」の入力欄は置かない。
- 連続日数・空いた日数・期限切れ件数は表示しない。
- 「語」と書かず「用語」と書く。用語は本文で初めて出たところで名前と説明を一緒に教え、最後の節は「今日の用語」のまとめにする（クイズにしない）。

## 知見を貯める

- 単元を作る・直すときは `docs/unit-checklist.md` を使う。`docs/lessons.md`（知見ログ）は全部を読まず、背景が要るときに L-番号や単元の番号で grep する。
- ほかの単元にも効く失敗・指摘に気づいたら `docs/lessons.md` に1項目足す。2回起きたことはチェックリストか CI の検査に昇格させる。

## Git

- main へ直接 push しない。`feat/<番号>-<短い名前>` ブランチから PR を出し、本文に `Closes #<番号>` を書く。
- コミットは Conventional Commits（`feat:`・`fix:`・`chore:` など）、命令形。
