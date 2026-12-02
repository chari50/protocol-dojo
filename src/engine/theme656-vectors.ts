import type { TestVector } from "./vectors";

/**
 * Test vectors of units 6-5 (schema.ts) and 6-6 (mqtt.ts), spread into TEST_VECTORS. Worked by
 * hand. 6-5: facility-point-gateway ADR 0012 (additive → minor, breaking → major; receivers skip
 * unknown fields and key on the major). 6-6: reads at minute 0, 2, 4, … before the end; HTTPS POSTs
 * once per API, MQTT publishes once per value (OASIS MQTT 5.0 §1.2: the Server forwards to the
 * matching subscriptions).
 */

const AHU1 = "site1/AHU-1/RA-T";
const AHU1SA = "site1/AHU-1/SA-T";

export const THEME656_VECTORS: readonly TestVector[] = [
  {
    id: "schema-bump-minor",
    calc: "schema_bump",
    input: { from: "1.1", bump: "minor" },
    expected: "1.2",
    note: "6-5: 項目を足すと右の数を上げ、1.1 は 1.2",
  },
  {
    id: "schema-bump-major",
    calc: "schema_bump",
    input: { from: "1.1", bump: "major" },
    expected: "2.0",
    note: "6-5: 左の数を上げると右の数は 0 に戻り、1.1 は 2.0",
  },
  {
    id: "schema-bump-history",
    calc: "schema_bump",
    input: { from: "1.0", bump: "minor" },
    expected: "1.1",
    note: "6-5 触る: 製品は 0.9 で maintenance・tags を足し、1.0 を 1.1 にした",
  },
  {
    id: "schema-bump-keep",
    calc: "schema_bump",
    input: { from: "1.0", bump: "keep" },
    expected: "1.0",
    note: "6-5 触る: 版をそのままにしたとき",
  },
  {
    id: "schema-needed-add",
    calc: "schema_needed",
    input: { change: "add" },
    expected: "minor",
    note: "ADR 0012 の rule 1・3: 任意の項目を足すのは、受け手を壊さない変更",
  },
  {
    id: "schema-needed-rename",
    calc: "schema_needed",
    input: { change: "rename" },
    expected: "major",
    note: "ADR 0012 の rule 2: 項目の名前を変えるのは、左の数を上げる変更",
  },
  {
    id: "schema-needed-meaning",
    calc: "schema_needed",
    input: { change: "meaning" },
    expected: "major",
    note: "ADR 0012 の rule 2: 名前が同じでも、意味を変えるのは左の数を上げる変更",
  },
  {
    id: "schema-outcome-add-minor",
    calc: "schema_outcome",
    input: { receiver: 1, version: "1.2", change: "add" },
    expected: "read",
    note: "6-5-a: 1.x の受け手は知らない unit_code を飛ばし、value を今までどおり描く",
  },
  {
    id: "schema-outcome-meaning-major",
    calc: "schema_outcome",
    input: { receiver: 1, version: "2.0", change: "meaning" },
    expected: "held",
    note: "6-5-b: 左の数が 2 なので、読まずに保留の箱へ",
  },
  {
    id: "schema-outcome-meaning-minor",
    calc: "schema_outcome",
    input: { receiver: 1, version: "1.2", change: "meaning" },
    expected: "misread",
    note: "6-5-h: 左の数が 1 のままなので、10倍した整数を今までの意味で描く",
  },
  {
    id: "schema-outcome-rename-keep",
    calc: "schema_outcome",
    input: { receiver: 1, version: "1.1", change: "rename" },
    expected: "missing",
    note: "6-5 確認: tag_name を tag に変えて 1.1 のままだと、受け手は tag_name を見つけられない",
  },
  {
    id: "schema-outcome-rename-major",
    calc: "schema_outcome",
    input: { receiver: 1, version: "2.0", change: "rename" },
    expected: "held",
    note: "6-5 確認: 2.0 にすれば、改修前の受け手は読まずに保留の箱へ",
  },
  {
    id: "schema-outcome-add-major",
    calc: "schema_outcome",
    input: { receiver: 1, version: "2.0", change: "add" },
    expected: "held",
    note: "6-5 触る: 足すだけでも左の数を上げると、1.x の受け手は保留する",
  },
  {
    id: "schema-misread-pm9",
    calc: "schema_misread",
    input: { value: 12.5, factor: 10 },
    expected: 125,
    note: "6-5-h: PM-9 の 12.5 kW を 10倍した整数で送ると、受け手は 125 と描く",
  },
  {
    id: "schema-misread-ahu1",
    calc: "schema_misread",
    input: { value: 23.5, factor: 10 },
    expected: 235,
    note: "6-5 触る: AHU-1 の還気温度 23.5 ℃ は、10倍した整数で 235",
  },
  {
    id: "mqtt-sends-https-3",
    calc: "mqtt_sends",
    input: { method: "https", duration: 10, interval: 2, apps: 3 },
    expected: 15,
    note: "6-6-a: 0・2・4・6・8分の5回読み、3つの API へ1回ずつ POST して 15回",
  },
  {
    id: "mqtt-sends-mqtt-3",
    calc: "mqtt_sends",
    input: { method: "mqtt", duration: 10, interval: 2, apps: 3 },
    expected: 5,
    note: "6-6-b: 読むたびに1回 publish し、購読するアプリの数によらず5回",
  },
  {
    id: "mqtt-sends-https-4",
    calc: "mqtt_sends",
    input: { method: "https", duration: 10, interval: 2, apps: 4 },
    expected: 20,
    note: "6-6-h: 4つの API へ5回ずつで 20回",
  },
  {
    id: "mqtt-sends-https-3-end",
    calc: "mqtt_sends",
    input: { method: "https", duration: 10, interval: 2, apps: 3, include_end: true },
    expected: 18,
    note: "6-6-a の読み違い: 10分ちょうどの回も数えると 6回 × 3",
  },
  {
    id: "mqtt-sends-mqtt-3-end",
    calc: "mqtt_sends",
    input: { method: "mqtt", duration: 10, interval: 2, apps: 3, include_end: true },
    expected: 6,
    note: "6-6-b の読み違い: 10分ちょうどの回も数えると 6回",
  },
  {
    id: "mqtt-sends-https-4-end",
    calc: "mqtt_sends",
    input: { method: "https", duration: 10, interval: 2, apps: 4, include_end: true },
    expected: 24,
    note: "6-6-h の読み違い: 6回 × 4",
  },
  {
    id: "mqtt-forwarded-check",
    calc: "mqtt_forwarded",
    input: { topic: AHU1, subs: [[AHU1], [AHU1], [AHU1SA]] },
    expected: 2,
    note: "6-6 確認: AHU-1 のトピックを購読する保存アプリ・画面アプリの2つ。AHU-1 の給気温度だけを購読する分析アプリには配られない",
  },
  {
    id: "mqtt-forwarded-touch-one",
    calc: "mqtt_forwarded",
    input: { topic: AHU1, subs: [[AHU1], []] },
    expected: 1,
    note: "6-6 触る: 画面アプリが購読する前は、保存アプリだけ",
  },
];
