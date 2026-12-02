import type { TestVector } from "./vectors";

/**
 * Test vectors of units 8-4 (guards.ts) and 8-5 (segment.ts), spread into TEST_VECTORS. Worked
 * by hand. 8-4: an attempt meets the gateway's code, then the network rule, then the device's
 * permission; the gateway's code stops only what its own program sends, the network rule only
 * what comes from another machine, the device only a write with the gateway's user. 8-5 (NIST SP
 * 800-41 Rev. 1 §2.1.2・§4): what no rule line lets through is blocked, a reply to a connection
 * let out passes, traffic inside one network never meets the firewall.
 */

const W = { user: "gateway", op: "write" };

export const THEME8_VECTORS: readonly TestVector[] = [
  {
    id: "guard-tool-readonly",
    calc: "guard_stop",
    input: { from: "gw-machine", ...W },
    expected: "device",
    note: "8-4-a: GW-1 の機械の試験の道具は、ゲートウェイの守りも送り元の守りも通り、GW-1 の合言葉には読むことだけを許しているので UPS-1 が断る",
  },
  {
    id: "guard-office-readwrite",
    calc: "guard_stop",
    input: { from: "other-machine", ...W, device: false },
    expected: "network",
    note: "8-4-b: 事務のパソコンからの SET は、UPS-1 が書き込みも許す合言葉でも、GW-1 の機械以外からなので UPS-1 の送り元の絞り込みで止まる",
  },
  {
    id: "guard-tool-readwrite",
    calc: "guard_stop",
    input: { from: "gw-machine", ...W, device: false },
    expected: "written",
    note: "8-4 触る（相手の機器の守りを外す）: 試験の道具が GW-1 の機械から、書き込みも許す合言葉で SET を送ると、どこでも止まらない",
  },
  {
    id: "guard-office-no-source-check",
    calc: "guard_stop",
    input: { from: "other-machine", ...W, network: false },
    expected: "device",
    note: "8-4-h: 送り元の守りがないと、事務のパソコンの SET は UPS-1 まで届き、読むだけの合言葉なので UPS-1 が断る",
  },
  {
    id: "guard-check-subnet-admin",
    calc: "guard_stop",
    input: { from: "other-machine", ...W, network: false, device: false },
    expected: "written",
    note: "8-4 確認: 192.0.2.0/24 全体を受け付ける R-1 に、同じネットの端末が管理者の GW-1 のユーザーで書くと、書き換わる",
  },
  {
    id: "guard-bad-build",
    calc: "guard_stop",
    input: { from: "gw-program", ...W },
    expected: "gateway",
    note: "8-4 触る: 書き込みを足した版は、CI で止まり、配られない",
  },
  {
    id: "guard-bad-build-no-gateway",
    calc: "guard_stop",
    input: { from: "gw-program", ...W, gateway: false },
    expected: "device",
    note: "8-4 触る: ゲートウェイの守りを外すと、書き込みを足した版の書き込みは、読むだけのユーザーなのでサーバーが断る",
  },
  {
    id: "guard-copied-no-network",
    calc: "guard_stop",
    input: { from: "other-machine", ...W, network: false },
    expected: "device",
    note: "8-4 触る: 送り元の守りを外すと、漏れたパスワードの事務のパソコンの書き込みは、サーバーが断る",
  },
  {
    id: "guard-admin-no-network",
    calc: "guard_stop",
    input: { from: "other-machine", user: "admin", op: "write", network: false },
    expected: "written",
    note: "8-4 触る: 送り元の守りを外すと、管理者のユーザーの書き込みは書き換える",
  },
  {
    id: "guard-read",
    calc: "guard_stop",
    input: { from: "gw-program", user: "gateway", op: "read", gateway: false, network: false, device: false },
    expected: "read",
    note: "8-4 触る: 読むやりとりは、守りを外しても外さなくても読める",
  },
  {
    id: "seg-predict-a",
    calc: "seg_predict_count",
    input: { rules: ["out443"] },
    expected: 3,
    note: "8-5-a: ア（同じネット）・イ（行に当たる）・ウ（イへの返事）が届き、エ・オは止まる",
  },
  {
    id: "seg-predict-b",
    calc: "seg_predict_count",
    input: { rules: ["out443", "officeField"] },
    expected: 4,
    note: "8-5-b: 版 a の3つに、事務のネットから設備のネットへの行で エ が加わる",
  },
  {
    id: "seg-predict-h",
    calc: "seg_predict_count",
    input: { rules: ["net22"] },
    expected: 2,
    note: "8-5-h: ア（同じネット）と オ（行に当たる）。イは行がなく止まり、ウはイが出ないので返事もない",
  },
  {
    id: "seg-predict-none",
    calc: "seg_predict_count",
    input: { rules: [] },
    expected: 1,
    note: "行がなければ、同じネットの ア だけが届く",
  },
  {
    id: "seg-touch-reply",
    calc: "seg_touch_result",
    input: { rules: ["out443"], flow: "t2" },
    expected: "reply",
    note: "8-5 触る: API の返事は、GW-1 から始めた通信への返事として届く",
  },
  {
    id: "seg-touch-reply-none",
    calc: "seg_touch_result",
    input: { rules: [], flow: "t2" },
    expected: "denied",
    note: "8-5 触る: 送る行がなければ、返事も来ない",
  },
  {
    id: "seg-touch-same-net",
    calc: "seg_touch_result",
    input: { rules: [], flow: "t3" },
    expected: "same-net",
    note: "8-5 触る: GW-1 → PM-9 の 502番は同じネットの中で、ファイアウォールを通らない",
  },
  {
    id: "seg-touch-office502",
    calc: "seg_touch_result",
    input: { rules: ["office502"], flow: "t6" },
    expected: "rule",
    note: "8-5 触る: 事務のネットから PM-9 の 502番の行で、事務のパソコンの要求が届く",
  },
  {
    id: "seg-touch-office502-internet",
    calc: "seg_touch_result",
    input: { rules: ["office502"], flow: "t7" },
    expected: "denied",
    note: "8-5 触る: 事務のネットの行は、インターネットからの通信には当たらない",
  },
];
