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
];
