import type { TestVector } from "./vectors";

/**
 * Test vectors of units 2-9 and 3-9, spread into TEST_VECTORS. Worked by hand:
 *
 * - 2-9: the server samples at (k − ½)·S (125・375・625・875 ms for S = 250 in 0〜1000 ms); a
 *   value changing every 40 ms differs at every sample, so each sample is queued. The queue
 *   keeps the newest QueueSize values (discardOldest TRUE, OPC 10000-4 §5.13.1.5). The server
 *   never samples below its minimum (§5.13.1.2: revisedSamplingInterval ≥ the minimum).
 * - 3-9: a broadcast from subnet A reaches A, and also every other subnet with a relay when A
 *   has one (bacpypes3 0.0.110 BIPBBMD). A: 7 devices (3-6), B: 3, C: 2.
 */
const A = { change: 40, queue: 10, publishing: 1000, minimum: 200 };

export const DEEP_2_9_3_9_VECTORS: readonly TestVector[] = [
  {
    id: "opc-250-1000",
    calc: "opc_cycle_values",
    input: { ...A, sampling: 250 },
    expected: 4,
    note: "125・375・625・875 ms の4回。1125 ms は次の通知",
  },
  {
    id: "opc-200-1000",
    calc: "opc_cycle_values",
    input: { ...A, sampling: 200 },
    expected: 5,
    note: "100・300・500・700・900 ms の5回",
  },
  {
    id: "opc-250-1500",
    calc: "opc_cycle_values",
    input: { ...A, sampling: 250, publishing: 1500 },
    expected: 6,
    note: "125〜1375 ms の6回",
  },
  {
    id: "opc-changes-1000",
    calc: "opc_changes",
    input: { publishing: 1000, change: 40 },
    expected: 25,
    note: "40 ms ごとの変化は 1000 ms に25回",
  },
  {
    id: "opc-revised-up",
    calc: "opc_revised",
    input: { requested: 100, minimum: 200 },
    expected: 200,
    note: "最小より短く頼むと、サーバーは最小の 200 ms を返す",
  },
  {
    id: "opc-revised-kept",
    calc: "opc_revised",
    input: { requested: 250, minimum: 200 },
    expected: 250,
    note: "最小より長ければ、頼んだまま",
  },
  {
    id: "opc-revised-100-sampled-as-200",
    calc: "opc_cycle_values",
    input: { ...A, sampling: 100 },
    expected: 5,
    note: "100 ms を頼んでも 200 ms で見るので、1000 ms に5回",
  },
  {
    id: "opc-queue-one",
    calc: "opc_cycle_values",
    input: { ...A, sampling: 250, queue: 1 },
    expected: 1,
    note: "キューが1なら、いちばん新しい値の1つだけ",
  },
  {
    id: "opc-queue-one-dropped",
    calc: "opc_cycle_dropped",
    input: { ...A, sampling: 250, queue: 1 },
    expected: 3,
    note: "4回見た値のうち3つは捨てられる",
  },
  {
    id: "opc-overflow-dropped",
    calc: "opc_cycle_dropped",
    input: { ...A, sampling: 200, queue: 5, publishing: 2000 },
    expected: 5,
    note: "2000 ms に10回見て、キュー5に入りきらない5つを古いほうから捨てる",
  },
  {
    id: "opc-claim-publish-faster",
    calc: "opc_window_values",
    input: { sampling: 1000, queue: 1, publishing: 100, change: 100, minimum: 100, window: 1000 },
    expected: 1,
    note: "Sampling 1000 ms・Publishing 100 ms では、1秒に届く値は1つ（500 ms に見た値）",
  },
  {
    id: "opc-claim-fixed",
    calc: "opc_window_values",
    input: { sampling: 100, queue: 10, publishing: 1000, change: 100, minimum: 100, window: 1000 },
    expected: 10,
    note: "Sampling 100 ms・QueueSize 10・Publishing 1000 ms なら、1秒に10個がまとめて届く",
  },
  {
    id: "opc-claim-queue-short",
    calc: "opc_window_values",
    input: { sampling: 100, queue: 9, publishing: 1000, change: 100, minimum: 100, window: 1000 },
    expected: 9,
    note: "QueueSize が9だと、いちばん古い1つが捨てられる",
  },
  { id: "bip-none", calc: "bip_reached", input: { relays: [] }, expected: 7, note: "放送は A の7台だけ" },
  {
    id: "bip-a-only",
    calc: "bip_reached",
    input: { relays: ["A"] },
    expected: 7,
    note: "相手の中継がなければ、A の外へは運ばれない",
  },
  {
    id: "bip-a-b",
    calc: "bip_reached",
    input: { relays: ["A", "B"] },
    expected: 10,
    note: "A の7台と B の3台",
  },
  {
    id: "bip-a-c",
    calc: "bip_reached",
    input: { relays: ["A", "C"] },
    expected: 9,
    note: "A の7台と C の2台",
  },
  {
    id: "bip-b-c",
    calc: "bip_reached",
    input: { relays: ["B", "C"] },
    expected: 7,
    note: "送り手のサブネット A に中継がなければ、B・C の中継は放送を受けない",
  },
  { id: "bip-all", calc: "bip_reached", input: { relays: ["A", "B", "C"] }, expected: 12, note: "3つとも" },
  {
    id: "bip-subnets-a-c",
    calc: "bip_subnets",
    input: { relays: ["A", "C"] },
    expected: "A・C",
    note: "B には着かない",
  },
  {
    id: "bip-targeted-6101",
    calc: "bip_targeted",
    input: { relays: ["A", "C"], instance: 6101 },
    expected: "no",
    note: "範囲 6101〜6101 の Who-Is も放送なので、中継のない B には着かない",
  },
  {
    id: "bip-targeted-7101",
    calc: "bip_targeted",
    input: { relays: ["A", "C"], instance: 7101 },
    expected: "yes",
    note: "C には中継があるので着く",
  },
  {
    id: "bip-targeted-6101-far-only",
    calc: "bip_targeted",
    input: { relays: ["B"], instance: 6101 },
    expected: "no",
    note: "中継が相手の B にだけあっても、送り手の A に受けて運ぶ機器がないので着かない（3-9 の確認）",
  },
  {
    id: "bip-targeted-7101-far-only",
    calc: "bip_targeted",
    input: { relays: ["B"], instance: 7101 },
    expected: "no",
    note: "C にも A にも中継がないので着かない（3-9 の確認）",
  },
  {
    id: "bip-reached-far-only",
    calc: "bip_reached",
    input: { relays: ["B"] },
    expected: 7,
    note: "中継が B にだけなら、範囲なしの Who-Is も A の7台だけ",
  },
  {
    id: "bip-unicast-6101",
    calc: "bip_unicast",
    input: { ip: "198.51.100.61" },
    expected: "AHU-61",
    note: "宛先を1台に決めた読み取りは、IP ルーターを越える",
  },
];
