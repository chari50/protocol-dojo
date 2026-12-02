<!-- 前提カードの絵（```fig の中）と、補足の1文です。src/content/primer.ts が読みます。 -->

```fig 設定ファイルに書くのは名前
gateway.yaml  token_env: GATEWAY_API_TOKEN
secrets.env   GATEWAY_API_TOKEN=（トークンの中身）
```

トークンの中身は、ゲートウェイ機の中の root だけが読めるファイルに置き、起動するときに渡します（8-2）。
