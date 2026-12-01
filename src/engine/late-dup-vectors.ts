import type { TestVector } from "./vectors";

/**
 * Test vectors of units 6-4 (dedup.ts) and 7-3 (late.ts), spread into TEST_VECTORS. Worked by hand:
 *
 * - 6-4: an attempt cut on the request never reaches the API; one cut on the reply reaches it
 *   and is stored, but the gateway sees no reply and sends the same item again. A table that
 *   adds every request keeps a row per arrival; a receiver that knows measurement_id answers
 *   409 to the second copy and adds nothing; a time-series DB merges the same point.
 * - 7-3: read every 10 minutes, 13時台 is 13:00〜13:50 (six reads, the stop left out as in 7-1).
 *   A read while the line is down arrives when the line is back. A job at 14:10 sees only the
 *   reads that arrived by then.
 */
export const LATE_DUP_VECTORS: readonly TestVector[] = [
  {
    id: "dup-reply-append-rows",
    calc: "dup_rows",
    input: { cut: "reply", receiver: "append" },
    expected: 2,
    note: "1回目は API が受けて足したあとに返事が消え、送り直した2回目も足されて2行",
  },
  {
    id: "dup-reply-append-arrived",
    calc: "dup_arrived",
    input: { cut: "reply", receiver: "append" },
    expected: 2,
    note: "返事の途中で切れた1回目も、要求は API に着いている",
  },
  {
    id: "dup-request-append-rows",
    calc: "dup_rows",
    input: { cut: "request", receiver: "append" },
    expected: 1,
    note: "要求の途中で切れた1回目は API に着かず、2回目だけが足される",
  },
  {
    id: "dup-request-append-attempts",
    calc: "dup_attempts",
    input: { cut: "request", receiver: "append" },
    expected: 2,
    note: "ゲートウェイから見ると、返事の途中で切れたときと同じく2回送る",
  },
  {
    id: "dup-reply-key-rows",
    calc: "dup_rows",
    input: { cut: "reply", receiver: "key" },
    expected: 1,
    note: "2回目は measurement_id が同じなので足さない",
  },
  {
    id: "dup-reply-key-409",
    calc: "dup_last_status",
    input: { cut: "reply", receiver: "key" },
    expected: 409,
    note: "知っているキーには 409。facility-point-gateway の classify_response は 409 を届いたとして扱う",
  },
  {
    id: "dup-request-key-200",
    calc: "dup_last_status",
    input: { cut: "request", receiver: "key" },
    expected: 200,
    note: "1回目が着いていなければ、2回目が初めての1件なので 200",
  },
  {
    id: "dup-reply-key-attempts",
    calc: "dup_attempts",
    input: { cut: "reply", receiver: "key" },
    expected: 2,
    note: "6-4 の確認: 1回目は返事なし（タイムアウト）、2回目に 409 が返って送り終わる",
  },
  {
    id: "dup-reply-key-arrived",
    calc: "dup_arrived",
    input: { cut: "reply", receiver: "key" },
    expected: 2,
    note: "409 が返ったのは、1回目の要求が着いて番号を覚えられていたから",
  },
  {
    id: "dup-reply-series-204",
    calc: "dup_last_status",
    input: { cut: "reply", receiver: "series" },
    expected: 204,
    note: "InfluxDB の書き込みは 204 を返す。2xx なので、この製品は届いたとして扱う",
  },
  {
    id: "dup-reply-series-rows",
    calc: "dup_rows",
    input: { cut: "reply", receiver: "series" },
    expected: 1,
    note: "InfluxDB は measurement・タグの組・時刻が同じ点を、新しい値で上書きして1つにする",
  },
  {
    id: "dup-none-append-rows",
    calc: "dup_rows",
    input: { cut: "none", receiver: "append" },
    expected: 1,
    note: "切れなければ1回送って1行",
  },
  {
    id: "dup-reply-append-lost2",
    calc: "dup_rows",
    input: { cut: "reply", receiver: "append", lost: 2 },
    expected: 3,
    note: "返事が2回続けて消えると、3回送って3行",
  },
  {
    id: "late-hour-reads-10min",
    calc: "late_hour_reads",
    input: { interval_min: 10, hour: "13:00", cut_from: "13:35", cut_to: "15:00" },
    expected: 6,
    note: "13:00・13:10・13:20・13:30・13:40・13:50",
  },
  {
    id: "late-reads-cut-1335",
    calc: "late_reads",
    input: { interval_min: 10, hour: "13:00", cut_from: "13:35", cut_to: "15:00" },
    expected: 2,
    note: "13:40・13:50 は切れている間に読み、15:00 に届く",
  },
  {
    id: "late-saved-once-cut-1335",
    calc: "late_saved_count",
    input: {
      interval_min: 10,
      hour: "13:00",
      cut_from: "13:35",
      cut_to: "15:00",
      offset_min: 10,
      clock: "15:30",
    },
    expected: 4,
    note: "14:10 に1回だけ計算した平均は 13:00〜13:30 の4件から。15:30 に見ても同じ",
  },
  {
    id: "late-saved-once-cut-1315",
    calc: "late_saved_count",
    input: {
      interval_min: 10,
      hour: "13:00",
      cut_from: "13:15",
      cut_to: "15:00",
      offset_min: 10,
      clock: "15:30",
    },
    expected: 2,
    note: "13:00・13:10 の2件から",
  },
  {
    id: "late-saved-once-5min-cut-1325",
    calc: "late_saved_count",
    input: {
      interval_min: 5,
      hour: "13:00",
      cut_from: "13:25",
      cut_to: "15:00",
      offset_min: 10,
      clock: "15:30",
    },
    expected: 5,
    note: "5分ごとなら 13:00〜13:20 の5件から",
  },
  {
    id: "late-saved-lookback3-1530",
    calc: "late_saved_count",
    input: {
      interval_min: 10,
      hour: "13:00",
      cut_from: "13:25",
      cut_to: "15:00",
      offset_min: 10,
      lookback_h: 3,
      clock: "15:30",
    },
    expected: 6,
    note: "15:10 の回が 13時台も計算し直し、15:00 に届いた3件も入って6件",
  },
  {
    id: "late-saved-lookback3-1410",
    calc: "late_saved_count",
    input: {
      interval_min: 10,
      hour: "13:00",
      cut_from: "13:25",
      cut_to: "15:00",
      offset_min: 10,
      lookback_h: 3,
      clock: "14:10",
    },
    expected: 3,
    note: "14:10 の時点では、計算し直す作りでも 13:00〜13:20 の3件しかない",
  },
  {
    id: "late-saved-offset50-cut-1315-1530",
    calc: "late_saved_count",
    input: {
      interval_min: 10,
      hour: "13:00",
      cut_from: "13:15",
      cut_to: "15:30",
      offset_min: 50,
      clock: "16:00",
    },
    expected: 2,
    note: "毎時50分に遅らせても、14:50 には 13:20 からの4件はまだ届いていない",
  },
  {
    id: "late-arrived-by-1530",
    calc: "late_arrived_by",
    input: { interval_min: 10, hour: "13:00", cut_from: "13:25", cut_to: "15:00", at: "15:30" },
    expected: 6,
    note: "15:30 には、DB に13時台の6件がそろっている",
  },
  {
    id: "late-mean-three",
    calc: "late_mean",
    input: { values: [16.2, 16.4, 16.3] },
    expected: 16.3,
    note: "(16.2 + 16.4 + 16.3) ÷ 3 = 16.3",
  },
  {
    id: "late-mean-six",
    calc: "late_mean",
    input: { values: [16.2, 16.4, 16.3, 17.8, 18.4, 18.9] },
    expected: 17.3,
    note: "104.0 ÷ 6 = 17.33… → 17.3",
  },
];
