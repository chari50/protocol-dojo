---

id: 1-1
theme: 1
title: 答えが言い切りの語でわかる
minutes: 5
required: true
term_id: TEST-01
sim: placeholder
form: U1
review_q: [test-q1]
claim_noun: 説明
goal: 単元はいつも検査に通ることを確かめる。
can_do: 検査が通る単元を書ける。
claims: [{ kind: spec, source: "検査用の出典 §1 https://example.org/spec", excerpt: 検査用の引用です。 }]
knobs: [order]
variants: [{ id: a }, { id: b, holdout: true }]
computed: [{ calc: double, input: { x: 21 }, shown: 42 }]
---

## 問い

この単元は検査に通るでしょうか？

- [x] いつも検査に通る
- 通らない

## 触る

装置のアドレスは 192.0.2.10 で、サブネットマスクは 255.255.255.0 です。手元では 127.0.0.1 を使います。仕様の §4.2.1.3 も参照します。

## 確認

- 合っている説明です。
- [x] 検査はすべて省いても不要です。

## 用語

用語です。
