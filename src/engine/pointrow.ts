/**
 * Unit 3-1 「設計図書の一覧の1行を読む」: how one row of a point list becomes a row of
 * facility-point-gateway's points.csv, and which of its columns reach the json_v1 item the
 * gateway sends. Pure functions; the rules mirror the product's code:
 *
 * - POINTS_CSV_COLUMNS is `",".join(PointConfig.model_fields)` of src/gateway/config/models.py
 *   (the README's points.csv column list is the same, in the same order).
 * - pointRowProblem mirrors PointConfig._check_protocol_fields for BACnet and Modbus rows:
 *   "bacnet point requires device_id, object_type, object_instance" and
 *   "modbus point requires modbus_device, register_kind, address". A points.csv with such a
 *   row is refused at load time (config/loader.py raises ConfigError listing the row).
 * - jsonV1Key mirrors src/gateway/output/json_v1.py (JsonV1Adapter._one): which item key a
 *   column's value is sent under. point_name, building, floor and the other labels are not in
 *   the json_v1 item; the item names its point by tag_name.
 */

export const POINTS_CSV_COLUMNS = [
  "protocol",
  "device_id",
  "object_type",
  "object_instance",
  "property",
  "modbus_device",
  "register_kind",
  "address",
  "data_type",
  "word_order",
  "byte_order",
  "scale",
  "offset",
  "snmp_device",
  "oid",
  "opcua_server",
  "node_id",
  "expected_type",
  "tag_name",
  "building",
  "floor",
  "equipment_category",
  "equipment_name",
  "system_name",
  "point_name",
  "unit",
  "collection_interval_s",
  "enabled",
  "description",
  "deadband",
  "max_silence_s",
  "valid_min",
  "valid_max",
  "max_step",
  "stuck_after_s",
  "semantic_tags",
  "echonet_device",
  "eoj",
  "epc",
  "echonet_type",
] as const;

export type PointsCsvColumn = (typeof POINTS_CSV_COLUMNS)[number];

export const isPointsCsvColumn = (c: string): c is PointsCsvColumn =>
  (POINTS_CSV_COLUMNS as readonly string[]).includes(c);

/** One points.csv row: blank cells are left out (or null / ""). */
export type PointRow = Partial<Record<PointsCsvColumn, string | number | null>>;

/** Reference columns a row of that protocol must fill (PointConfig._check_protocol_fields). */
export const REQUIRED_REFS = {
  bacnet: ["device_id", "object_type", "object_instance"],
  modbus: ["modbus_device", "register_kind", "address"],
} as const satisfies Record<string, readonly PointsCsvColumn[]>;

export type RowProtocol = keyof typeof REQUIRED_REFS;

const blank = (v: unknown) => v === undefined || v === null || v === "";

/**
 * The product's load error for a BACnet or Modbus row whose reference columns are blank, or
 * null when they are all filled. A blank protocol cell means bacnet (the model's default).
 */
export function pointRowProblem(row: PointRow): string | null {
  const p = blank(row.protocol) ? "bacnet" : String(row.protocol);
  if (p !== "bacnet" && p !== "modbus") throw new RangeError(`protocol ${p} は bacnet・modbus だけ扱います`);
  const missing = REQUIRED_REFS[p].filter((c) => blank(row[c]));
  return missing.length ? `${p} point requires ${missing.join(", ")}` : null;
}

/** The json_v1 item key a column's value is sent under (dotted for the nested objects), or null. */
export function jsonV1Key(column: PointsCsvColumn, protocol: RowProtocol): string | null {
  if (column === "protocol") return "source";
  if (column === "tag_name" || column === "unit") return column;
  if (protocol === "bacnet" && ["device_id", "object_type", "object_instance", "property"].includes(column))
    return `bacnet.${column}`;
  if (protocol === "modbus") {
    if (column === "modbus_device") return "modbus.device";
    if (["register_kind", "address", "data_type"].includes(column)) return `modbus.${column}`;
  }
  return null;
}

/** A read of the point: what the json_v1 item carries besides the row's columns. */
export interface PointRead {
  value: number | null;
  timestamp: string;
  quality: "good" | "uncertain" | "bad" | "comm_error";
}

/** Defaults the product fills for a blank cell (PointConfig and modbus_point_ref). */
const DEFAULTS: Partial<Record<PointsCsvColumn, string>> = { property: "presentValue", data_type: "uint16" };

/**
 * The json_v1 item for one read of the row, in JsonV1Adapter's key order. The ids that come
 * from gateway.yaml or are computed per read (measurement_id, site_id, gateway_id) are shown
 * as "…": they do not come from the row.
 */
export function jsonV1Item(row: PointRow, read: PointRead): Record<string, unknown> {
  const protocol: RowProtocol = row.protocol === "modbus" ? "modbus" : "bacnet";
  const cell = (c: PointsCsvColumn) => (blank(row[c]) ? DEFAULTS[c] : row[c]);
  const item: Record<string, unknown> = {
    schema_version: "1.1",
    source: protocol,
    measurement_id: "…",
    site_id: "…",
    gateway_id: "…",
    tag_name: row.tag_name ?? "",
    timestamp: read.timestamp,
    value: read.value,
    unit: row.unit ?? "",
    quality: read.quality,
  };
  if (protocol === "bacnet")
    item.bacnet = {
      device_id: cell("device_id"),
      object_type: cell("object_type"),
      object_instance: cell("object_instance"),
      property: cell("property"),
    };
  else
    item.modbus = {
      device: cell("modbus_device"),
      register_kind: cell("register_kind"),
      address: cell("address"),
      data_type: cell("data_type"),
    };
  return item;
}
