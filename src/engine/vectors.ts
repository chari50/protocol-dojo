/**
 * Fixed test vectors checked against real protocol libraries by hand
 * (and, where possible, in CI). Calculations must reproduce these exactly.
 * Add vectors here as calculations are added; never edit an existing one.
 */
export interface TestVector {
  id: string;
  calc: string;
  input: Record<string, unknown>;
  expected: number | string;
  /** Allowed relative error for floats. */
  tolerance?: number;
  note: string;
}

export const TEST_VECTORS: readonly TestVector[] = [
  {
    id: "wordorder-abcd-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "ABCD" },
    expected: 23.5,
    note: "0x41BC0000 は IEEE 754 float32 で 23.5",
  },
  {
    id: "wordorder-cdab-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "CDAB" },
    expected: 2.3579e-41,
    tolerance: 1e-3,
    note: "前後のワードを入れ替えると非正規化数の約 2.358e-41 になる",
  },
  {
    id: "wordorder-badc-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "BADC" },
    expected: -0.01177978515625,
    note: "各レジスタの中のバイトを入れ替えると 0xBC410000 で、負の小さな値になる",
  },
  {
    id: "wordorder-dcba-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "DCBA" },
    expected: 6.7533e-41,
    tolerance: 1e-3,
    note: "4バイトを逆に並べると 0x0000BC41 で、非正規化数の約 6.753e-41 になる",
  },
  {
    id: "wordorder-cdab-21.8",
    calc: "wordorder",
    input: { registers: [0x6666, 0x41ae], order: "CDAB" },
    expected: 21.8,
    tolerance: 1e-6,
    note: "ワードを入れ替えて記録する機器の 21.8（0x41AE6666）。float32 なので 21.79999924 になる",
  },
  // ---- theme 2: polling, COV, Trap (hand-checkable from the definitions in polling.ts, cov.ts, trap.ts)
  {
    id: "polling-reads-300-60",
    calc: "polling-reads-per-hour",
    input: { points: 300, interval: 60 },
    expected: 18000,
    note: "300点を60秒ごとに読むと、1時間に 300 × 3600 / 60 = 18000 回",
  },
  {
    id: "polling-reads-300-10",
    calc: "polling-reads-per-hour",
    input: { points: 300, interval: 10 },
    expected: 108000,
    note: "10秒ごとにすると6倍の 108000 回",
  },
  {
    id: "polling-flat-60-misses-peak",
    calc: "polling-max-seen",
    input: {
      signal: { seed: 1, duration: 600, base: 23.5, wobble: 0, peak: { start: 200, length: 20, rise: 2.5 } },
      interval: 60,
      firstRead: 7,
    },
    expected: 23.5,
    note: "読むのは 7, 67, 127, 187, 247 … 秒。200〜219秒の山（26.0℃）に1回も当たらず、最高は 23.5℃",
  },
  {
    id: "polling-flat-10-sees-peak",
    calc: "polling-max-seen",
    input: {
      signal: { seed: 1, duration: 600, base: 23.5, wobble: 0, peak: { start: 200, length: 20, rise: 2.5 } },
      interval: 10,
      firstRead: 7,
    },
    expected: 26,
    note: "10秒ごとなら 207秒と217秒が山に当たり、26.0℃ が記録に残る",
  },
  {
    id: "polling-flat-30-peak",
    calc: "polling-peak",
    input: {
      signal: { seed: 1, duration: 600, base: 23.5, wobble: 0, peak: { start: 200, length: 20, rise: 2.5 } },
      interval: 30,
      firstRead: 7,
    },
    expected: "seen",
    note: "30秒ごと（7, 37, …, 187, 217秒）では 217秒が山に当たる",
  },
  {
    id: "polling-question-interval-20s",
    calc: "polling-question-interval",
    input: {
      signal: { seed: 1, duration: 600, base: 23.5, wobble: 0, peak: { start: 200, length: 20, rise: 2.5 } },
      firstRead: 7,
      intervals: [10, 30, 60, 120],
    },
    expected: 60,
    note: "10秒は山より短い。30秒は 217秒が山に当たる。60秒（7, 67, …, 187, 247秒）は山を外すので 60",
  },
  {
    id: "cov-sends-0.3-of-0.5",
    calc: "cov-sends",
    input: { delta: 0.3, increment: 0.5 },
    expected: "not sent",
    note: "前回の通知から 0.3℃ の変化は、COV_Increment 0.5℃ に届かないので通知されない",
  },
  {
    id: "cov-sends-minus-0.5-of-0.5",
    calc: "cov-sends",
    input: { delta: -0.5, increment: 0.5 },
    expected: "sent",
    note: "下がる向きでも、幅ちょうど（0.5℃）変われば通知される（以上で送る）",
  },
  {
    id: "cov-hand-0.2",
    calc: "cov-notifications",
    input: {
      truth: [
        { t: 0, v: 22.0 },
        { t: 10, v: 22.1 },
        { t: 20, v: 22.3 },
        { t: 30, v: 22.4 },
        { t: 40, v: 22.9 },
      ],
      increment: 0.2,
      lifetime: 0,
    },
    expected: 3,
    note: "購読直後の 22.0、+0.3 の 22.3、+0.5 の 22.9 の3回。+0.1（22.1）と +0.1（22.4）は届かない",
  },
  {
    id: "cov-hand-0.2-gap",
    calc: "cov-gap-subscribed",
    input: {
      truth: [
        { t: 0, v: 22.0 },
        { t: 10, v: 22.1 },
        { t: 20, v: 22.3 },
        { t: 30, v: 22.4 },
        { t: 40, v: 22.9 },
      ],
      increment: 0.2,
      lifetime: 0,
    },
    expected: 0.1,
    note: "購読中のずれは COV_Increment より小さい（ここでは最大 0.1℃）",
  },
  {
    id: "cov-hand-expired",
    calc: "cov-notifications",
    input: {
      truth: [
        { t: 0, v: 22.0 },
        { t: 10, v: 22.1 },
        { t: 20, v: 22.3 },
        { t: 30, v: 22.4 },
        { t: 40, v: 22.9 },
      ],
      increment: 0.2,
      lifetime: 25,
    },
    expected: 2,
    note: "lifetime 25秒で購読が切れると、40秒の 22.9 は届かない（通知は 0秒と20秒の2回）",
  },
  {
    id: "cov-hand-expired-gap",
    calc: "cov-gap-expired",
    input: {
      truth: [
        { t: 0, v: 22.0 },
        { t: 10, v: 22.1 },
        { t: 20, v: 22.3 },
        { t: 30, v: 22.4 },
        { t: 40, v: 22.9 },
      ],
      increment: 0.2,
      lifetime: 25,
    },
    expected: 0.6,
    tolerance: 1e-9,
    note: "購読切れのあと、最後に届いた 22.3 と本当の 22.9 は 0.6℃ ずれたまま",
  },
  {
    id: "trap-lost-seed-1",
    calc: "trap-lost",
    input: { count: 3, seed: 1, rate: 0.3 },
    expected: "010",
    note: "mulberry32(1) の3つの値のうち 0.3 未満は2つ目だけ（同じ seed なら毎回同じ）",
  },
  {
    id: "trap-notice-get-60",
    calc: "trap-notice-delay",
    input: {
      initial: "通常",
      events: [
        { t: 90, state: "電池運転" },
        { t: 305, state: "電池残り少ない" },
        { t: 480, state: "通常" },
      ],
      duration: 600,
      loss: { lost: [1] },
      getInterval: 60,
    },
    expected: 55,
    note: "305秒の Trap が消えても、360秒の GET で状態が分かる（55秒後）",
  },
  {
    id: "trap-notice-get-300",
    calc: "trap-notice-delay",
    input: {
      initial: "通常",
      events: [
        { t: 90, state: "電池運転" },
        { t: 305, state: "電池残り少ない" },
        { t: 480, state: "通常" },
      ],
      duration: 600,
      loss: { lost: [1] },
      getInterval: 300,
    },
    expected: "never",
    note: "300秒ごとの GET は 300秒で Trap より前。次の 600秒より前の 480秒に状態が戻るので、気づけない",
  },
  {
    id: "modbus-wire-40001",
    calc: "modbus_wire",
    input: { address: 40001 },
    expected: 0,
    note: "保持レジスタ 40001 は、通信では 0 始まりのアドレス 0（Modbus Application Protocol V1.1b3 §4.4）",
  },
  {
    id: "modbus-wire-40101",
    calc: "modbus_wire",
    input: { address: 40101 },
    expected: 100,
    note: "仕様書の 40101 は保持レジスタ 101 番。要求 PDU には 100 を書く（pymodbus の address=100）",
  },
  {
    id: "modbus-wire-400201",
    calc: "modbus_wire",
    input: { address: 400201 },
    expected: 200,
    note: "6桁表記 400201 は保持レジスタ 201 番、通信では 200",
  },
  {
    id: "nodeid-string",
    calc: "nodeid",
    input: { ns: 2, id: "AHU-1.RA-T" },
    expected: "ns=2;s=AHU-1.RA-T",
    note: "NodeId の文字列表記（OPC 10000-6 §5.3.1.10）",
  },
  {
    id: "nodeid-numeric",
    calc: "nodeid",
    input: { ns: 4, id: 6012 },
    expected: "ns=4;i=6012",
    note: "数値の識別子は i= で書く",
  },
  {
    id: "oid-ups-battery-temperature",
    calc: "oid",
    input: { arcs: [1, 3, 6, 1, 2, 1, 33, 1, 2, 7] },
    expected: "1.3.6.1.2.1.33.1.2.7.0",
    note: "UPS-MIB upsBatteryTemperature（RFC 1628）。値が1つだけのオブジェクトは末尾に .0 を付けて GET する",
  },
  {
    id: "oid-sysuptime",
    calc: "oid",
    input: { arcs: [1, 3, 6, 1, 2, 1, 1, 3] },
    expected: "1.3.6.1.2.1.1.3.0",
    note: "sysUpTime.0（RFC 3418）",
  },
  {
    id: "bacnet-object-ai3",
    calc: "bacnet_object",
    input: { type: "analog-input", instance: 3 },
    expected: "analog-input,3",
    note: "オブジェクトは種別とインスタンス番号の組で指す（ASHRAE 135 §12）",
  },
  {
    id: "broadcast-192-0-2-0-24",
    calc: "broadcast",
    input: { network: "192.0.2.0/24" },
    expected: "192.0.2.255",
    note: "/24 のブロードキャストアドレスは末尾 .255（文書用の 192.0.2.0/24, RFC 5737）",
  },
  {
    id: "broadcast-203-0-113-0-26",
    calc: "broadcast",
    input: { network: "203.0.113.0/26" },
    expected: "203.0.113.63",
    note: "/26 は 64 アドレス。ブロードキャストは .63",
  },
  {
    id: "hosts-24",
    calc: "hosts",
    input: { network: "192.0.2.0/24" },
    expected: 254,
    note: "/24 で使えるホストは 256 − 2 = 254",
  },
  {
    id: "hosts-26",
    calc: "hosts",
    input: { network: "203.0.113.0/26" },
    expected: 62,
    note: "/26 で使えるホストは 64 − 2 = 62",
  },
  {
    id: "iso-ts-jst",
    calc: "iso_ts",
    input: { epoch_ms: 1796011500000, offset_min: 540 },
    expected: "2026-11-30T13:05:00+09:00",
    note: "2026-11-30 04:05:00 UTC を日本時間（+09:00）の RFC 3339 で書く",
  },
];
