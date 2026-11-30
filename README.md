# プロトコル道場

設備のデータをクラウドへ運ぶしくみ（BACnet・Modbus・OPC UA・SNMP → HTTPS・MQTT・時系列DB）を、1回5分の単元で学ぶ無料・オープンソースの学習アプリです。

> いまは作者の学習記録として作っている途中です。仕様は [#1](https://github.com/chari50/protocol-dojo/issues/1) にあります。
> 画面デザインの試作と採用の経緯は [`prototype/design-variants` ブランチ](https://github.com/chari50/protocol-dojo/tree/prototype/design-variants/prototype) にあります。

## 開発者向け

```bash
npm ci
npm run dev        # 開発サーバー
npm run check      # 型・lint・単体テスト
npm run e2e        # ビルドして Playwright で画面を確かめる
```

### しくみ

| 場所                 | 役割                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| `src/core/log/`      | 学習記録。追記だけのイベント列で、保存するのはこれだけ。進み具合・復習・累計は毎回ここから計算する |
| `src/core/progress/` | イベント列から計算するもの（単元の現在ステップなど）                                               |
| `src/content/`       | 単元 Markdown の書式（zod）と読み込み                                                              |
| `content/units/`     | 単元ファイル。1単元 = 1ファイル                                                                    |
| `src/engine/`        | 正解の数値を出す計算（純関数）。教材に数値を手書きしない                                           |
| `src/ui/shell/`      | 外枠・ルーティング（`#/`・`#/u/<単元>`・`#/glossary`・`#import=…`）                                             |
| `src/ui/unit/`       | 単元画面の枠（上のステージ＋下の引き出し＋固定の「次へ」）と、単元の種類ごとのビュー（`views/`）   |
| `src/ui/theme/`      | 色・文字・余白のトークン。色はここだけに書く                                                       |

### チケットごとの作業範囲

並行して進めても衝突しにくいよう、主に触る場所を分けています。共通部分（`src/core/log`・`src/content/schema.ts`・`src/ui/unit/UnitFrame.tsx` など）を変えるときは、PR の説明に理由を書いてください。

| チケット       | 主に触る場所                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| #3 単元1-1     | `content/units/1-1*`, `src/engine/wordorder*`, `src/ui/unit/views/wordorder*`, `src/ui/parts/{ahu,controller}*` |
| #4 ホーム      | `src/ui/home/*`, `src/core/progress/next-step*`, `src/ui/parts/building*`                                       |
| #5 教材の検査  | `scripts/check-content*`, `src/content/checks*`                                                                 |
| #6 用語集      | `src/ui/glossary/*`, `src/core/glossary/*`, `content/glossary/*`                                                |
| #7 #import     | `src/core/log/import*`, `src/ui/import/*`                                                                       |
| #8 初回の体験  | `src/ui/onboarding/*`, `content/units/u0*`                                                                      |
| #9 1-2〜1-4    | `content/units/1-[234]*`, `src/engine/address*`, `src/ui/unit/views/*` の追加                                   |
| #10 読み方     | `content/units/2-*`, `src/engine/{polling,cov,trap}*`, `src/ui/parts/timeline*`                                 |
| #11 復習       | `src/core/review/*`, `src/ui/review/*`                                                                          |
| #12 ふりかえり | `src/core/review/weekly*`, `src/ui/welcome-back/*`                                                              |
| #13 見やすさ   | `e2e/a11y*` と、見つかった問題の箇所                                                                            |

## ライセンス

- コード: MIT（[LICENSE](LICENSE)）
- 単元の本文: CC BY 4.0
- 用語集の元データ: CC0
- 使っている素材: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
