import { describe, expect, it } from "vitest";
import { isPointsCsvColumn, jsonV1Item, jsonV1Key, POINTS_CSV_COLUMNS, pointRowProblem } from "./pointrow";

/**
 * facility-point-gateway's README lists the points.csv columns; it must equal
 * `",".join(PointConfig.model_fields)` (the product's CLAUDE.md), checked there.
 */
const README_COLUMNS =
  "protocol, device_id, object_type, object_instance, property, modbus_device, register_kind, address, data_type, word_order, byte_order, scale, offset, snmp_device, oid, opcua_server, node_id, expected_type, tag_name, building, floor, equipment_category, equipment_name, system_name, point_name, unit, collection_interval_s, enabled, description, deadband, max_silence_s, valid_min, valid_max, max_step, stuck_after_s, semantic_tags, echonet_device, eoj, epc, echonet_type";

describe("points.csv columns", () => {
  it("are the product's PointConfig fields, in order", () => {
    expect(POINTS_CSV_COLUMNS.join(", ")).toBe(README_COLUMNS);
    expect(POINTS_CSV_COLUMNS).toHaveLength(40);
    expect(isPointsCsvColumn("point_name")).toBe(true);
    expect(isPointsCsvColumn("point_id")).toBe(false);
  });
});

describe("pointRowProblem", () => {
  it("names the blank reference columns, as the product's validator does", () => {
    expect(
      pointRowProblem({ protocol: "modbus", modbus_device: "PM-31", register_kind: "input_register" }),
    ).toBe("modbus point requires address");
    expect(pointRowProblem({ protocol: "modbus", point_name: "有効電力" })).toBe(
      "modbus point requires modbus_device, register_kind, address",
    );
    expect(pointRowProblem({ device_id: 1201, object_type: "analogInput", object_instance: "" })).toBe(
      "bacnet point requires object_instance",
    );
  });
  it("accepts address 0 (zero-based, not blank)", () => {
    expect(
      pointRowProblem({
        protocol: "modbus",
        modbus_device: "PM-31",
        register_kind: "input_register",
        address: 0,
      }),
    ).toBeNull();
  });
  it("refuses protocols it does not model", () => {
    expect(() => pointRowProblem({ protocol: "snmp" })).toThrow(RangeError);
  });
});

describe("jsonV1Key / jsonV1Item", () => {
  it("sends the reference columns inside the protocol's object, and never point_name", () => {
    expect(jsonV1Key("device_id", "bacnet")).toBe("bacnet.device_id");
    expect(jsonV1Key("modbus_device", "modbus")).toBe("modbus.device");
    expect(jsonV1Key("address", "modbus")).toBe("modbus.address");
    expect(jsonV1Key("address", "bacnet")).toBeNull();
    expect(jsonV1Key("protocol", "modbus")).toBe("source");
    for (const c of ["point_name", "building", "floor", "equipment_name", "description"] as const)
      expect(jsonV1Key(c, "bacnet")).toBeNull();
  });
  it("builds the item in the adapter's key order, with the product's defaults", () => {
    const item = jsonV1Item(
      {
        protocol: "bacnet",
        device_id: 1201,
        object_type: "analogInput",
        object_instance: 3,
        tag_name: "AHU-1.RA-T",
        unit: "℃",
      },
      { value: 24.1, timestamp: "2026-12-01T09:00:00+09:00", quality: "good" },
    );
    expect(Object.keys(item)).toEqual([
      "schema_version",
      "source",
      "measurement_id",
      "site_id",
      "gateway_id",
      "tag_name",
      "timestamp",
      "value",
      "unit",
      "quality",
      "bacnet",
    ]);
    expect(item.bacnet).toEqual({
      device_id: 1201,
      object_type: "analogInput",
      object_instance: 3,
      property: "presentValue",
    });
    const mb = jsonV1Item(
      {
        protocol: "modbus",
        modbus_device: "PM-31",
        register_kind: "input_register",
        address: 0,
        tag_name: "PM-31.P",
      },
      { value: 1, timestamp: "2026-12-01T09:00:00+09:00", quality: "good" },
    );
    expect(mb.modbus).toEqual({
      device: "PM-31",
      register_kind: "input_register",
      address: 0,
      data_type: "uint16",
    });
    expect(mb).not.toHaveProperty("point_name");
  });
});
