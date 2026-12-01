<!-- 前提カードの絵（```fig の中）と、補足の1文です。src/content/primer.ts が読みます。 -->

```fig 1つの値に付く3つの時刻
source_ts   機器が値に付けた時刻
gateway_ts  ゲートウェイが読んだ時刻
received_ts クラウドが受けた時刻
```

だれが付けた時刻かで、名前を分けます。グラフの時刻には gateway_ts か source_ts を使い、received_ts は別に残します。
