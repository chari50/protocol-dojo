import {
  combineWords,
  encodeWords,
  formatReading,
  isoWithOffset,
  localClock,
  PAYLOAD_FIELDS,
  type PayloadField,
  type PointPayload,
  type WordOrder,
} from "../../../engine";

/**
 * Versions of 1-8 (差し替え版). Inputs only: the point, the value the controller holds
 * (read through the same word-order path as 4-4), the unit and the time the gateway read
 * it. The shown value and the timestamp text come from src/engine.
 */
export interface PayloadVariantInput {
  id: string;
  holdout?: boolean;
  point: string;
  pointId: string;
  /** Value the controller holds (float32). */
  value: number;
  /** How the device lays out the two registers (decoded with the same order). */
  order: WordOrder;
  unit: string;
  /** How the unit is said to the learner: "℃". */
  unitLabel: string;
  /** When the gateway read the value (UTC ms) and the site's UTC offset in minutes. */
  readAt: number;
  offsetMin: number;
}

export const PAYLOAD_VARIANT_INPUTS: readonly PayloadVariantInput[] = [
  {
    id: "1-3-a",
    point: "還気温度",
    pointId: "AHU-1.RA-T",
    value: 23.5,
    order: "ABCD",
    unit: "degC",
    unitLabel: "℃",
    readAt: Date.UTC(2026, 10, 30, 4, 5, 0),
    offsetMin: 540,
  },
  {
    id: "1-3-b",
    point: "給気温度",
    pointId: "AHU-1.SA-T",
    value: 15.5,
    order: "CDAB",
    unit: "degC",
    unitLabel: "℃",
    readAt: Date.UTC(2026, 10, 30, 23, 40, 0),
    offsetMin: 540,
  },
  {
    id: "1-3-c",
    point: "冷水入口温度",
    pointId: "AHU-1.CHW-T",
    value: 7.5,
    order: "ABCD",
    unit: "degC",
    unitLabel: "℃",
    readAt: Date.UTC(2026, 11, 1, 1, 15, 0),
    offsetMin: 540,
  },
  {
    id: "1-3-h",
    holdout: true,
    point: "外気温度",
    pointId: "AHU-1.OA-T",
    value: 8.5,
    order: "ABCD",
    unit: "degC",
    unitLabel: "℃",
    readAt: Date.UTC(2026, 11, 2, 21, 30, 0),
    offsetMin: 540,
  },
];

export interface PayloadVariant extends PayloadVariantInput {
  /** The decoded value as the cloud shows it. */
  shown: string;
  /** When the gateway read the value, RFC 3339 with offset (the payload's gateway_ts). */
  gatewayTs: string;
  clock: string;
  payload: PointPayload;
}

export function buildPayloadVariant(v: PayloadVariantInput): PayloadVariant {
  const shown = formatReading(combineWords(encodeWords(v.value, v.order), v.order));
  const gatewayTs = isoWithOffset(v.readAt, v.offsetMin);
  return {
    ...v,
    shown,
    gatewayTs,
    clock: localClock(v.readAt, v.offsetMin),
    payload: { point_id: v.pointId, value: Number(shown), unit: v.unit, gateway_ts: gatewayTs },
  };
}

export const PAYLOAD_VARIANTS: readonly PayloadVariant[] = PAYLOAD_VARIANT_INPUTS.map(buildPayloadVariant);

/** The order the knob adds fields in: the value is there from the start. */
export const ADD_ORDER: readonly PayloadField[] = ["value", "point_id", "unit", "gateway_ts"];

/** Fields present when `count` fields are in (1..4). */
export function fieldsFor(count: number): PayloadField[] {
  const n = Math.min(PAYLOAD_FIELDS.length, Math.max(1, Math.trunc(count)));
  return ADD_ORDER.slice(0, n);
}
