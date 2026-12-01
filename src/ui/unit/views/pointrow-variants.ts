import {
  isoWithOffset,
  jsonV1Item,
  jsonV1Key,
  type PointRead,
  type PointRow,
  type PointsCsvColumn,
  pointRowProblem,
  type RowProtocol,
} from "../../../engine";

/**
 * Unit 3-1 「設計図書の一覧の1行を読む」: two rows of a point list (one BACnet, one Modbus).
 * Card by card, the learner says what each cell tells the gateway (which device, which point
 * in it, or a label sent with the value); after a right pick the screen names the
 * facility-point-gateway points.csv column and the json_v1 key, both from src/engine/pointrow.ts.
 *
 * Devices: AHU-1 is BACnet device 1201 with 還気温度 analog-input 3 and 給気温度 analog-input 4,
 * as in 1-7 (address-variants 1-2-a・1-2-b). PM-31 is this unit's own meter (no other unit
 * uses the name; 5-5's PM-5〜PM-10 and PM-21〜PM-23 are other meters, L-035).
 */

export type Role = "device" | "place" | "label";
export const ROLES: readonly Role[] = ["device", "place", "label"];

/** The three picks, as the learner reads them. */
export const ROLE_LABEL: Readonly<Record<Role, string>> = {
  device: "読みに行く相手",
  place: "相手の中で読む場所",
  label: "読む先は変えない添え書き",
};

export type Heading = "点名称" | "機器" | "種別" | "アドレス" | "単位";
export const HEADINGS: readonly Heading[] = ["点名称", "機器", "種別", "アドレス", "単位"];

export interface ListRow {
  key: "ra" | "pw";
  protocol: RowProtocol;
  /** The row as the point list writes it. */
  cells: Readonly<Record<Heading, string>>;
  /** The same point as a points.csv row (blank columns left out). */
  csv: PointRow;
  read: PointRead;
}

/** 2026-12-01 09:00 in Japan, the time of the read shown in the json_v1 items. */
const READ_AT = isoWithOffset(Date.UTC(2026, 11, 1, 0, 0, 0), 540);

export const LIST_ROWS: readonly ListRow[] = [
  {
    key: "ra",
    protocol: "bacnet",
    cells: { 点名称: "AHU-1 還気温度", 機器: "1201", 種別: "analog-input", アドレス: "3", 単位: "℃" },
    csv: {
      protocol: "bacnet",
      device_id: 1201,
      object_type: "analogInput",
      object_instance: 3,
      tag_name: "AHU-1.RA-T",
      point_name: "AHU-1 還気温度",
      unit: "℃",
      enabled: "true",
    },
    read: { value: 24.1, timestamp: READ_AT, quality: "good" },
  },
  {
    key: "pw",
    protocol: "modbus",
    cells: { 点名称: "PM-31 有効電力", 機器: "PM-31", 種別: "入力レジスタ", アドレス: "0", 単位: "kW" },
    csv: {
      protocol: "modbus",
      modbus_device: "PM-31",
      register_kind: "input_register",
      address: 0,
      data_type: "float32",
      tag_name: "PM-31.P",
      point_name: "PM-31 有効電力",
      unit: "kW",
      enabled: "true",
    },
    read: { value: 12.4, timestamp: READ_AT, quality: "good" },
  },
];

export const rowOf = (key: ListRow["key"]): ListRow => {
  const r = LIST_ROWS.find((x) => x.key === key);
  if (!r) throw new Error(`row ${key}`);
  return r;
};

/** One cell of the list the learner sorts. */
export interface Cell {
  key: string;
  row: ListRow["key"];
  heading: Heading;
  role: Role;
  /** The points.csv column the cell goes into. */
  column: PointsCsvColumn;
  /** Said after a right pick, after the column and the json_v1 key. */
  extra?: string;
}

/**
 * Eight cards for three picks (more cards than answers, L-043): the same pick comes up two
 * to four times, and the last card is not the only one left of its pick.
 */
export const CELLS: readonly Cell[] = [
  {
    key: "ra-name",
    row: "ra",
    heading: "点名称",
    role: "label",
    column: "point_name",
    extra: "点名称は points.csv の中で人が読むための名前で、どの点を読むかは変えません。",
  },
  {
    key: "ra-dev",
    row: "ra",
    heading: "機器",
    role: "device",
    column: "device_id",
    extra:
      "1201 は BACnet の機器番号です。ゲートウェイはこの番号で機器を探して IP アドレスを知るので、gateway.yaml に機器を書く必要はありません（書いて決めておくこともできます）。",
  },
  {
    key: "ra-kind",
    row: "ra",
    heading: "種別",
    role: "place",
    column: "object_type",
    extra:
      "種別とアドレスの2つの組で、機器の中のどの点かが決まります。この製品では analog-input を analogInput と書きます。",
  },
  {
    key: "ra-addr",
    row: "ra",
    heading: "アドレス",
    role: "place",
    column: "object_instance",
    extra:
      "BACnet では、この番号をインスタンス番号と呼びます。IP アドレスとは別の番号で、種別との組で機器の中の点が決まります。",
  },
  { key: "ra-unit", row: "ra", heading: "単位", role: "label", column: "unit" },
  {
    key: "pw-kind",
    row: "pw",
    heading: "種別",
    role: "place",
    column: "register_kind",
    extra: "Modbus では、表の種類（入力レジスタ）とアドレスの組で点が決まります。",
  },
  {
    key: "pw-dev",
    row: "pw",
    heading: "機器",
    role: "device",
    column: "modbus_device",
    extra:
      "PM-31 の IP アドレスなどは gateway.yaml（機器の住所を書く設定ファイル）に書き、points.csv ではその名前で指します。",
  },
  {
    key: "pw-addr",
    row: "pw",
    heading: "アドレス",
    role: "place",
    column: "address",
    extra:
      "この一覧の 0 は、そのまま address 列に書けます。一覧によって数え方が違うことは 3-3 で学びます。一覧に無い値の型（data_type）は、機器のレジスタ表で確かめて書きます。PM-31 は float32 で、レジスタ 0・1 の2つを使います。data_type 列が空だと、この製品は uint16 として読みます。",
  },
];

export const cellText = (c: Cell): string => rowOf(c.row).cells[c.heading];
const csvText = (c: Cell): string => String(rowOf(c.row).csv[c.column] ?? "");

/** What the json_v1 item does with the cell's column, from the engine. */
export function jsonText(c: Cell): string {
  const row = rowOf(c.row);
  const key = jsonV1Key(c.column, row.protocol);
  if (key) return `送る1件（json_v1）では ${key} に入ります。`;
  return `送る1件（json_v1）には入りません。1件で点を指すのは tag_name（${row.csv.tag_name}）です。`;
}

/** Said once a cell is sorted right. */
export const cellNote = (c: Cell): string =>
  `そうです。points.csv では ${c.column} 列に ${csvText(c)} と書きます。${jsonText(c)}${c.extra ?? ""}`;

export const RETRY = "その欄を見て、ゲートウェイが何を決めるのかを考え、もう一度選びましょう。";

// ---------------------------------------------------------------- 予想

export interface PointRowVariant {
  id: string;
  holdout?: boolean;
  /** The cell the 予想 asks about (always in the AHU-1 row, highlighted on the figure). */
  cell: string;
}

export const POINTROW_VARIANTS: readonly PointRowVariant[] = [
  { id: "3-1-a", cell: "ra-name" },
  { id: "3-1-b", cell: "ra-unit" },
  { id: "3-1-h", holdout: true, cell: "ra-addr" },
];

export const cellOf = (key: string): Cell => {
  const c = CELLS.find((x) => x.key === key);
  if (!c) throw new Error(`cell ${key}`);
  return c;
};

export const PREDICT_ROW = rowOf("ra");

/** Whether the 予想's cell is sent in the json_v1 item (engine jsonV1Key). */
export const isSent = (v: PointRowVariant): boolean => {
  const c = cellOf(v.cell);
  return jsonV1Key(c.column, rowOf(c.row).protocol) !== null;
};

export function pointrowVars(v: PointRowVariant): Record<string, string> {
  const c = cellOf(v.cell);
  const sent = isSent(v);
  const answer = sent
    ? `入ります。points.csv の ${c.column} 列に書いた ${csvText(c)} が、${jsonText(c).replace("送る1件（json_v1）では ", "送る1件の ")}${c.column === "unit" ? "機器が持つ単位の設定ではなく、points.csv に人が書いた値です。" : ""}`
    : `入りません。この製品が送る1件（json_v1）で点を指すのは tag_name（${PREDICT_ROW.csv.tag_name}）です。点名称は points.csv の point_name 列に書く、人が読むための名前です。`;
  return {
    col: c.heading,
    val: cellText(c),
    right: sent ? "入る" : "入らない",
    wrong: sent ? "入らない" : "入る",
    answer,
  };
}

// ---------------------------------------------------------------- 確認

/** The 確認's row: PM-31 (the AI makes its points.csv row). */
export const CHECK_ROW = rowOf("pw");

/** The product's load error for the AI's row (address left blank), from the engine. */
export const AI_ROW_ERROR =
  pointRowProblem({
    protocol: "modbus",
    modbus_device: "PM-31",
    register_kind: "input_register",
    point_name: CHECK_ROW.csv.point_name ?? "",
    unit: "kW",
  }) ?? "";

// ---------------------------------------------------------------- 触る

export interface PointRowProgress {
  sorted: string[];
  current: Cell | null;
  last: { cell: Cell; pick: Role; right: boolean } | null;
  done: boolean;
}

const isRole = (x: unknown): x is Role => (ROLES as readonly unknown[]).includes(x);

/** Cards sorted, in order, from `sort` actions (read defensively). */
export function pointrowProgress(actions: readonly Record<string, unknown>[]): PointRowProgress {
  const sorted: string[] = [];
  let last: PointRowProgress["last"] = null;
  const cur = () => CELLS.find((c) => !sorted.includes(c.key)) ?? null;
  for (const a of actions) {
    if (a.action !== "sort" || !isRole(a.pick)) continue;
    const c = cur();
    if (!c || a.cell !== c.key) continue;
    const right = a.pick === c.role;
    if (right) sorted.push(c.key);
    last = { cell: c, pick: a.pick, right };
  }
  const current = cur();
  return { sorted, current, last, done: current === null };
}

export const sortFeedback = (last: NonNullable<PointRowProgress["last"]>): string =>
  last.right ? cellNote(last.cell) : RETRY;

/** The row's points.csv columns that are not blank, in the file's column order. */
export function csvCells(row: ListRow): [PointsCsvColumn, string][] {
  return (Object.keys(row.csv) as PointsCsvColumn[]).map((k) => [k, String(row.csv[k])]);
}

/** One line of the json_v1 item, with the dotted key it shows (for highlighting). */
export interface JsonLine {
  text: string;
  path: string | null;
}

/** The json_v1 item of the row as indented lines, each with its dotted key. */
export function jsonLines(row: ListRow): JsonLine[] {
  const item = jsonV1Item(row.csv, row.read);
  const out: JsonLine[] = [{ text: "{", path: null }];
  const entries = Object.entries(item);
  entries.forEach(([k, v], i) => {
    const comma = i < entries.length - 1 ? "," : "";
    if (v && typeof v === "object") {
      out.push({ text: `  "${k}": {`, path: null });
      const inner = Object.entries(v as Record<string, unknown>);
      inner.forEach(([ik, iv], j) => {
        out.push({
          text: `    "${ik}": ${JSON.stringify(iv)}${j < inner.length - 1 ? "," : ""}`,
          path: `${k}.${ik}`,
        });
      });
      out.push({ text: `  }${comma}`, path: null });
    } else out.push({ text: `  "${k}": ${JSON.stringify(v)}${comma}`, path: k });
  });
  out.push({ text: "}", path: null });
  return out;
}

/** The points.csv columns and json_v1 keys lit by the cards sorted so far, for a row. */
export function litFor(row: ListRow, sorted: readonly string[]): { columns: Set<string>; keys: Set<string> } {
  const columns = new Set<string>();
  const keys = new Set<string>();
  for (const c of CELLS) {
    if (c.row !== row.key || !sorted.includes(c.key)) continue;
    columns.add(c.column);
    const k = jsonV1Key(c.column, row.protocol);
    if (k) keys.add(k);
  }
  return { columns, keys };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const POINTROW_WORDS: readonly [string, string][] = [
  [
    "facility-point-gateway",
    "この道場で例にしているゲートウェイの製品です。読む点を points.csv に書き、読んだ値を json_v1 という形でクラウドへ送ります。",
  ],
  [
    "points.csv",
    "製品が読む点を、1行に1点ずつ書く表のファイルです。プロトコルで使わない列は空にし、画面には空でない列だけを出しています。",
  ],
  [
    "json_v1",
    "製品がクラウドへ送る1件の形です。1-8 で組んだ送るデータの point_id は tag_name、gateway_ts は timestamp という名前で入ります。quality は値の品質で、5-1 で学びます。ほかの項目（schema_version・source・measurement_id・site_id・gateway_id）は、送り先が1件を見分けるための欄で、この単元では見なくてかまいません。json_v1 は形の名前で、中の schema_version は版の番号です。bacnet の property は、points.csv の property 列が空のとき presentValue（いまの値）になります。",
  ],
  [
    "tag_name",
    "送る1件で点を指す名前です。points.csv を書く人が、ほかの行と重ならないように決めます。設計図書の一覧には無い列です。",
  ],
];

export const POINTROW_DONE =
  "8つの欄を振り分けました。ゲートウェイが読みに行く相手と、相手の中で読む場所を決めるのは、機器・種別・アドレス（Modbus ではさらに値の型）の欄でした。点名称と単位は、読む先は変えない添え書きでした。単位は送る1件に入り、点名称は送る1件には入らない、人が読むための名前です。";

/** The point list as text (for the sheet). */
export function listText(rows: readonly ListRow[] = LIST_ROWS): string {
  return [
    `  | ${HEADINGS.join(" | ")} |`,
    ...rows.map((r) => `  | ${HEADINGS.map((h) => r.cells[h]).join(" | ")} |`),
  ].join("\n");
}

export const LIST_CAPTION = "監視点の一覧（設計図書から2行。1行目は BACnet、2行目は Modbus）";

export function pointrowSheetStage(v: PointRowVariant, step: "predict" | "check"): string {
  if (step === "predict") {
    const c = cellOf(v.cell);
    return [
      `画面の図（問いの上に出ます）: 「この行」は ${PREDICT_ROW.cells.点名称} の行（1行目）で、${c.heading}の欄に印が付いています。図は ${LIST_CAPTION}。`,
      "",
      listText(),
    ].join("\n");
  }
  return [`画面の図（確認の上に出ます）: ${LIST_CAPTION}のうち、PM-31 の行`, "", listText([CHECK_ROW])].join(
    "\n",
  );
}

/** The 触る screen as text for `npm run sheet`. */
export function pointrowSheetTouch(): string {
  const picks = ROLES.map((r) => ROLE_LABEL[r]).join("／");
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...POINTROW_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `ためすこと: 一覧の欄のカードが1枚ずつ出ます（${CELLS.length}枚。選ぶものは ${ROLES.length}つなので、同じものになるカードもあります）。それぞれ「この欄は、ゲートウェイに何を伝える？」に ${picks} から選びます。`,
    "",
    listText(),
    "",
    ...CELLS.map(
      (c, i) => `- カード${i + 1}: ${rowOf(c.row).cells.点名称} の行の ${c.heading}「${cellText(c)}」`,
    ),
    "",
    "画面の下には、いまのカードの行の points.csv（空でない列）と送る1件（json_v1）が出ています。振り分け終えた欄の列と項目には印が付きます。",
    "",
    ...LIST_ROWS.flatMap((r) => [
      `${r.cells.点名称} の行の points.csv（空でない列）: ${csvCells(r)
        .map(([k, t]) => `${k}=${t}`)
        .join("、")}`,
      "",
      "```json",
      ...jsonLines(r).map((l) => l.text),
      "```",
      "",
    ]),
    "選んだあとに出る文（そのカードで選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...CELLS.map(
      (c, i) => `- カード${i + 1}: 違うものを選ぶと「${RETRY}」、合うものを選ぶと「${cellNote(c)}」`,
    ),
    `- 全部終えると: 「${POINTROW_DONE}」`,
  ].join("\n");
}
