---

id: 1-1
theme: 1
title: MACアドレス
minutes: 5
required: true
term_id: TEST-01
sim: placeholder
form: U1
review_q: [test-q1]
claim_noun: 説明
goal: 検査が通る単元の形を確かめる。
can_do: 検査が通る単元を書ける。
claims: [{ kind: spec, source: "検査用の出典 §1 https://example.org/spec", excerpt: 検査用の引用です。 }]
knobs: [order]
variants: [{ id: a }, { id: b, holdout: true }]
computed: [{ calc: double, input: { x: 21 }, shown: 42 }]
---

## 問い

この単元は検査に通るでしょうか？

## 触る

装置のアドレスは 192.0.2.10 で、サブネットマスクは 255.255.255.0 です。MAC は 00:1A:2B:3C:4D:5E です。手元では 127.0.0.1 を使います。仕様の §4.2.1.3 も参照します。

## 確認

ここで新しく出る略語は OID だけです。

## 用語

用語です。
