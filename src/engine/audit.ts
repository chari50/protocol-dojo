/**
 * Unit 8-7 「長いAI出力の総点検」: whether one setting of an AI's design agrees with the device
 * document and with the rules met in earlier units. Nothing new is taught here; every check
 * reuses an earlier unit's function:
 *
 * - table / function code (3-2): readFunctionCode of the table the document number names,
 * - address (3-3): a 5-digit document number such as 30012 is register 12 of the input
 *   registers, so the request address (facility-point-gateway's zero-based `address`) is 11,
 * - scale (1-4・4-2): the document's ×0.1 is multiplied, as the product's `scale` column is
 *   (value = raw × scale + offset, src/gateway/config/models.py PointConfig.scale),
 * - time (5-2): a Modbus response has no time field; the value's time is when the gateway read
 *   it (the product sends that read time as `timestamp`), not when the cloud received it,
 * - writes (8-3): a read-only gateway sends the read function codes 01–04 only,
 * - secrets (8-2): a settings line must not hold the secret itself (exposesSecret),
 * - TLS (6-1): https:// alone is not enough; the server's certificate is verified
 *   (facility-point-gateway's ApiConfig.verify_tls, True by default).
 */
import type { ModbusTable } from "./address";
import { readDocAddress, readFunctionCode } from "./modbus-table";
import { applyScale } from "./scale";
import { exposesSecret } from "./secret";

export type AuditItem =
  /** Read the document's point with this function code. */
  | { kind: "fc"; doc: string; fc: number }
  /** Read the document's point from this table (the product's register_kind column). */
  | { kind: "table"; doc: string; table: ModbusTable }
  /** The request address of the document's point (the product's zero-based address column). */
  | { kind: "address"; doc: string; address: number }
  /** Multiply what is read by `scale`; the document says ×`factor`. */
  | { kind: "scale"; factor: number; scale: number }
  /** Which time goes with the value. */
  | { kind: "time"; from: "gateway" | "received" }
  /** A function code the gateway sends to the device. */
  | { kind: "write"; fc: number }
  /** One line of a settings file. */
  | { kind: "secret"; key: string; value: string }
  /** Whether the server's certificate is verified when sending over https (verify_tls). */
  | { kind: "tls"; verify: boolean }
  /** A setting with nothing to compare against the document (kept as it is). */
  | { kind: "fine" };

/** The table and the request address of a 5-digit document number (30012 → input, 11). */
export function auditDoc(doc: string): { table: ModbusTable; number: number; address: number } {
  const d = readDocAddress(doc, "5digit");
  return { table: d.table, number: d.number, address: d.address };
}

/** The read function code of the document number's table (30012 → 4, 40031 → 3, 10003 → 2). */
export const auditFunctionCode = (doc: string): number => readFunctionCode(auditDoc(doc).table);

/** The value sent for `raw` read with `scale` in the scale column (235, 1 → 235; 235, 0.1 → 23.5). */
export const auditSent = (raw: number, scale: number): number => applyScale(raw, scale);

/** Whether one setting agrees with the document and the rules. */
export function auditOk(item: AuditItem): boolean {
  switch (item.kind) {
    case "fc":
      return item.fc === auditFunctionCode(item.doc);
    case "table":
      return item.table === auditDoc(item.doc).table;
    case "address":
      return item.address === auditDoc(item.doc).address;
    case "scale":
      return item.scale === item.factor;
    case "time":
      return item.from === "gateway";
    case "write":
      return Number.isInteger(item.fc) && item.fc >= 1 && item.fc <= 4;
    case "secret":
      return !exposesSecret(item.key, item.value);
    case "tls":
      return item.verify;
    case "fine":
      return true;
  }
}

/** How many of the settings (each a list of checks, all of which must pass) are wrong. */
export function auditErrors(settings: readonly (readonly AuditItem[])[]): number {
  return settings.filter((s) => !s.every(auditOk)).length;
}
