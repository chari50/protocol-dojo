import type { TestVector } from "./vectors";

/**
 * Test vectors of units 7-7 (semtags.ts) and 8-8 (opcsec.ts), spread into TEST_VECTORS. Worked by
 * hand from the scenes in deep-7-7-8-8-scenes.ts.
 *
 * 7-7 予想 (six points): 1 AHU-1.RA-T return air temp sensor・2 AHU-1.SA-T discharge air temp
 * sensor・3 AHU-1.RA-RH return air humidity sensor・4 AHU-2.TE-1 return air temp sensor・
 * 5 北空調機 還気温度 return air temp sensor・6 北空調機 給気温度 discharge air temp sensor. A marker search
 * picks a point only when it carries every marker asked for; a name search reads the letters.
 *
 * 8-8 (OPC 10000-2 §4.8): Sign leaves the content readable, SignAndEncrypt does not, None does
 * neither. §4.10・§5.1.10: the client accepts a server whose certificate is in its trust list.
 */

export const DEEP_7_7_8_8_VECTORS: readonly TestVector[] = [
  {
    id: "sem-a-right",
    calc: "sem_by_markers",
    input: { set: "predict", query: "return air temp sensor" },
    expected: 3,
    note: "7-7-a: 1・4・5。3 は temp を持たない",
  },
  {
    id: "sem-a-loose",
    calc: "sem_by_markers",
    input: { set: "predict", query: "return air sensor" },
    expected: 4,
    note: "7-7-a の読み違い: temp を見落とすと、還気湿度（3）も拾う",
  },
  {
    id: "sem-a-name",
    calc: "sem_by_name",
    input: { set: "predict", text: "RA-T" },
    expected: 1,
    note: "7-7-a の読み違い: 名前の RA-T で探すと 1 だけ（AHU-1.RA-RH は RA-R、AHU-2.TE-1 は名前に RA がない）",
  },
  {
    id: "sem-b-right",
    calc: "sem_by_markers",
    input: { set: "predict", query: "air temp sensor" },
    expected: 5,
    note: "7-7-b: 還気と給気の温度 1・2・4・5・6。3 は temp を持たない",
  },
  {
    id: "sem-b-loose",
    calc: "sem_by_markers",
    input: { set: "predict", query: "air sensor" },
    expected: 6,
    note: "7-7-b の読み違い: temp を見落とすと6点とも拾う",
  },
  {
    id: "sem-b-name",
    calc: "sem_by_name",
    input: { set: "predict", text: "温度" },
    expected: 2,
    note: "7-7-b の読み違い: 名前の「温度」で探すと B館の 5・6 だけ",
  },
  {
    id: "sem-h-right",
    calc: "sem_by_markers",
    input: { set: "predict", query: "return air sensor" },
    expected: 4,
    note: "7-7-h: 還気の温度と湿度 1・3・4・5",
  },
  {
    id: "sem-h-name",
    calc: "sem_by_name",
    input: { set: "predict", text: "RA-" },
    expected: 2,
    note: "7-7-h の読み違い: 名前の RA- で探すと A館の 1・3 だけ",
  },
  {
    id: "sem-discharge",
    calc: "sem_by_markers",
    input: { set: "predict", query: "discharge air temp sensor" },
    expected: 2,
    note: "給気温度は 2・6",
  },
  {
    id: "sem-touch-untagged",
    calc: "sem_by_markers",
    input: { set: "touch", query: "return air temp sensor" },
    expected: 0,
    note: "7-7 触る: 印を付ける前は、印で探しても何も拾わない",
  },
  {
    id: "sem-touch-name",
    calc: "sem_by_name",
    input: { set: "touch", text: "RA-T" },
    expected: 1,
    note: "7-7 触る: 名前の RA-T では A館の AHU-1.RA-T だけ。B館の AC-2.T1 は拾わない",
  },
  {
    id: "opc-a-readable",
    calc: "opc_readable",
    input: { offered: "a" },
    expected: 3,
    note: "8-8-a: None と Sign の2つ。SignAndEncrypt の2つは読めない",
  },
  {
    id: "opc-a-none",
    calc: "opc_mode_count",
    input: { offered: "a", mode: "None" },
    expected: 1,
    note: "8-8 の読み違い: Sign も暗号だと思うと None の1つだけ",
  },
  {
    id: "opc-a-encrypt",
    calc: "opc_mode_count",
    input: { offered: "a", mode: "SignAndEncrypt" },
    expected: 2,
    note: "8-8-a: 数えない組",
  },
  {
    id: "opc-b-readable",
    calc: "opc_readable",
    input: { offered: "b" },
    expected: 2,
    note: "8-8-b: None と Aes256_Sha256_RsaPss の Sign",
  },
  {
    id: "opc-h-readable",
    calc: "opc_readable",
    input: { offered: "h" },
    expected: 4,
    note: "8-8-h: None と3つの Sign",
  },
  {
    id: "opc-connect-real",
    calc: "opc_connect",
    input: { policy: "Aes256_Sha256_RsaPss", trust: "list", peer: "real" },
    expected: "connected",
    note: "一覧にある証明書のサーバーにはつなぐ",
  },
  {
    id: "opc-connect-rogue",
    calc: "opc_connect",
    input: { policy: "Aes256_Sha256_RsaPss", trust: "list", peer: "rogue" },
    expected: "refused",
    note: "8-8 触る: なりすました機械は自分の証明書を示すので、一覧になく、つながない（§5.1.10）",
  },
  {
    id: "opc-connect-any",
    calc: "opc_connect",
    input: { policy: "Aes256_Sha256_RsaPss", trust: "any", peer: "rogue" },
    expected: "connected",
    note: "8-8 確認: 証明書を照らさずに受け入れると、なりすました機械にもつなぐ",
  },
  {
    id: "opc-connect-none",
    calc: "opc_connect",
    input: { policy: "None", trust: "list", peer: "rogue" },
    expected: "connected",
    note: "方式 None では証明書を確かめないので、相手を見分けられない",
  },
];
