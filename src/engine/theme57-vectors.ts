import type { TestVector } from "./vectors";

/**
 * Test vectors of units 5-4 and 5-7 (valuecheck.ts), spread into TEST_VECTORS. Worked by hand from
 * facility-point-gateway's valuecheck.py: range first, then |value − previous read| > max_step
 * (the previous read, flagged or not), then stuck (`>=`) counted from the read where the value
 * first appeared. A failed read is value null, quality comm_error, and is not checked.
 */

/** 5-4 触る: the room temperature every 5 min (10:00〜10:35); the line drops after 10:05. */
const ROOM = [24.0, 24.1, 24.3, 24.2, 24.4, 24.5, 24.4, 24.6];
const SCENE = { values: ROOM, cut_from: 2, interval_s: 300 };

/** 5-7 触る: AHU-1 給気温度 every minute (13:00〜13:09). */
const SA_RANGE = [16.2, 16.3, 16.1, 16.4, 85.0, 16.3, 16.2, 16.4, 16.3, 16.2];
const SA_JUMP = [16.2, 16.3, 16.1, 16.4, 21.0, 21.3, 21.5, 21.6, 21.6, 21.7];
const SA_RULES = { valid_min: 0, valid_max: 50, max_step: 3 };
const RA_RULES = { valid_min: 0, valid_max: 50, max_step: 2 };

export const THEME57_VECTORS: readonly TestVector[] = [
  {
    id: "stale-quality-behind",
    calc: "stale_quality",
    input: { cut: "behind" },
    expected: "good",
    note: "制御盤の先が切れても、制御盤は最後の値で答えるので、読み取りは成功する",
  },
  {
    id: "stale-quality-gw",
    calc: "stale_quality",
    input: { cut: "gw" },
    expected: "comm_error",
    note: "ゲートウェイと制御盤の間が切れると返事がなく、comm_error（mapping.py _quality_for）",
  },
  {
    id: "stale-gw-value",
    calc: "stale_run_value",
    input: { ...SCENE, cut: "gw", index: 4 },
    expected: "null",
    note: "読めなかった回の value は null",
  },
  {
    id: "stale-behind-value",
    calc: "stale_run_value",
    input: { ...SCENE, cut: "behind", index: 7 },
    expected: 24.1,
    note: "10:35 も、10:05 に集めた 24.1 のまま",
  },
  {
    id: "stale-behind-good",
    calc: "stale_run_count",
    input: { ...SCENE, cut: "behind", quality: "good" },
    expected: 6,
    note: "10:10〜10:35 の6件とも good",
  },
  {
    id: "stale-gw-comm",
    calc: "stale_run_count",
    input: { ...SCENE, cut: "gw", quality: "comm_error" },
    expected: 6,
    note: "10:10〜10:35 の6件とも comm_error",
  },
  {
    id: "stale-stuck-1200-uncertain",
    calc: "stale_run_count",
    input: { ...SCENE, cut: "behind", stuck_after_s: 1200, quality: "uncertain" },
    expected: 3,
    note: "24.1 は 10:05（300秒）から。10:25（1500秒）で 1200 秒ちょうど（>=）。10:25・10:30・10:35",
  },
  {
    id: "stale-stuck-1200-first",
    calc: "stale_run_quality",
    input: { ...SCENE, cut: "behind", stuck_after_s: 1200, index: 5 },
    expected: "uncertain",
    note: "境目ちょうどの 10:25 は uncertain（valuecheck.py の >=）",
  },
  {
    id: "stale-stuck-1200-before",
    calc: "stale_run_quality",
    input: { ...SCENE, cut: "behind", stuck_after_s: 1200, index: 4 },
    expected: "good",
    note: "10:20 は 900 秒で、まだ good",
  },
  {
    id: "stale-stuck-1201-edge",
    calc: "stale_run_count",
    input: { ...SCENE, cut: "behind", stuck_after_s: 1201, quality: "uncertain" },
    expected: 2,
    note: "1201 秒なら 10:25 は届かず、10:30・10:35 の2件",
  },
  {
    id: "stale-stuck-gw-none",
    calc: "stale_run_count",
    input: { ...SCENE, cut: "gw", stuck_after_s: 1200, quality: "uncertain" },
    expected: 0,
    note: "読めなかった回は検査しない。comm_error のまま",
  },
  {
    id: "hold-good-10min",
    calc: "hold_good_count",
    input: { values: [24.3, null, null, null, null, null, null, null, null, null, null], interval_s: 60 },
    expected: 10,
    note: "最後に読めた値を good で送る作りでは、読めなかった10回が10件とも good になる",
  },
  {
    id: "stale-check-comm-10min",
    calc: "stale_run_count",
    input: {
      values: [24.3, 24.3, 24.4, 24.4, 24.5, 24.5, 24.4, 24.4, 24.3, 24.3, 24.2],
      cut_from: 1,
      interval_s: 60,
      cut: "gw",
      quality: "comm_error",
    },
    expected: 10,
    note: "製品は、LAN が抜けた10分の10回を、10件とも comm_error で送る",
  },
  // ---- 5-7 予想
  {
    id: "vc-spike-back",
    calc: "vc_uncertain",
    input: { values: [24.1, 24.2, 31.0, 24.3, 24.4], ...RA_RULES },
    expected: 2,
    note: "31.0（24.2 との差 6.8）と、戻った 24.3（31.0 との差 6.7）",
  },
  {
    id: "vc-spike-back-misread",
    calc: "vc_baseline_misread",
    input: { values: [24.1, 24.2, 31.0, 24.3, 24.4], ...RA_RULES },
    expected: 1,
    note: "通った値（24.2）と比べる読み違いでは、戻った 24.3 は数えない",
  },
  {
    id: "vc-step-stays",
    calc: "vc_uncertain",
    input: { values: [24.1, 24.2, 27.5, 27.6, 27.5], ...RA_RULES },
    expected: 1,
    note: "27.5 だけ。27.6・27.5 は前の回との差 0.1",
  },
  {
    id: "vc-step-stays-misread",
    calc: "vc_baseline_misread",
    input: { values: [24.1, 24.2, 27.5, 27.6, 27.5], ...RA_RULES },
    expected: 3,
    note: "通った 24.2 と比べ続けると、27.5・27.6・27.5 の3回",
  },
  {
    id: "vc-range-back",
    calc: "vc_uncertain",
    input: { values: [23.8, 23.9, 85.0, 24.0, 24.0], ...RA_RULES },
    expected: 2,
    note: "85.0 は範囲の外、24.0 は 85.0 との差 61.0。最後の 24.0 は差 0",
  },
  {
    id: "vc-range-back-misread",
    calc: "vc_baseline_misread",
    input: { values: [23.8, 23.9, 85.0, 24.0, 24.0], ...RA_RULES },
    expected: 1,
    note: "通った 23.9 と比べると、戻った 24.0 は差 0.1",
  },
  {
    id: "vc-range-first",
    calc: "vc_flag",
    input: { values: [23.8, 23.9, 85.0, 24.0], interval_s: 60, index: 2, ...RA_RULES },
    expected: "out_of_range",
    note: "範囲を先に見る（差が max_step を超えていても out_of_range）",
  },
  {
    id: "vc-step-edge",
    calc: "vc_flag",
    input: { values: [20, 23], interval_s: 60, index: 1, max_step: 3 },
    expected: "none",
    note: "差がちょうど max_step なら印は付かない（> で比べる）",
  },
  // ---- 5-7 触る
  {
    id: "vc-touch-range-mark",
    calc: "vc_uncertain",
    input: { values: SA_RANGE, ...SA_RULES },
    expected: 2,
    note: "13:04 の 85.0（範囲の外）と 13:05 の 16.3（差 68.7）",
  },
  {
    id: "vc-touch-range-drop",
    calc: "vc_arrived",
    input: { values: SA_RANGE, ...SA_RULES, how: "drop" },
    expected: 8,
    note: "捨てる作りでは、10回のうち2件が届かない",
  },
  {
    id: "vc-touch-range-mark-arrived",
    calc: "vc_arrived",
    input: { values: SA_RANGE, ...SA_RULES, how: "mark" },
    expected: 10,
    note: "印を付けて送れば10件とも届く",
  },
  {
    id: "vc-touch-jump-mark",
    calc: "vc_uncertain",
    input: { values: SA_JUMP, ...SA_RULES },
    expected: 1,
    note: "13:04 の 21.0（16.4 との差 4.6）だけ",
  },
  {
    id: "vc-touch-jump-drop",
    calc: "vc_arrived",
    input: { values: SA_JUMP, ...SA_RULES, how: "drop" },
    expected: 9,
    note: "本当に上がった最初の回が届かない",
  },
  // ---- 5-7 確認
  {
    id: "vc-check-errorcode",
    calc: "vc_flag",
    input: { values: [12.4, 3276.7, 12.5], interval_s: 60, index: 1, valid_min: -20, valid_max: 50 },
    expected: "out_of_range",
    note: "32767 × 0.1 = 3276.7℃ は valid_max 50 の外",
  },
  {
    id: "vc-check-errorcode-back",
    calc: "vc_flag",
    input: { values: [12.4, 3276.7, 12.5], interval_s: 60, index: 2, valid_min: -20, valid_max: 50 },
    expected: "none",
    note: "max_step が空なら、戻った回には印が付かない",
  },
];
