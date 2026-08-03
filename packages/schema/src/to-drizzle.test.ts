import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineCategory } from "./category.js";
import { bool, enumOf, float, int, json, relation, text, textArray } from "./fields.js";
import { toChildTables, toDrizzleTable } from "./to-drizzle.js";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5"] }),
    maxGpuLength: int({ label: "Max GPU length", description: "g", unit: "mm" }),
    noiseDba: float({ label: "Noise", description: "n", unit: "dBA", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "c" }),
    outputs: textArray({ label: "Outputs", description: "o" }),
    connectors: json({ label: "Connectors", description: "c", schema: z.array(z.string()) }),
    m2Slots: relation({
      label: "M.2 slots",
      description: "m",
      table: "example_m2_slots",
      fields: {
        pcieGen: int({ label: "Gen", description: "g", unit: "gen" }),
        sharedWith: textArray({ label: "Shared with", description: "s" }),
        note: text({ label: "Note", description: "n", nullable: true }),
      },
    }),
  },
});

const table = toDrizzleTable(example);
const columns = getTableColumns(table);

describe("toDrizzleTable", () => {
  it("uses the declared table name", () => {
    expect(getTableName(table)).toBe("examples");
  });

  it("adds a part_id primary key and an extra jsonb column", () => {
    expect(columns.partId?.name).toBe("part_id");
    expect(columns.partId?.primary).toBe(true);
    expect(columns.extra?.name).toBe("extra");
  });

  it("converts field names to snake_case column names", () => {
    expect(columns.maxGpuLength?.name).toBe("max_gpu_length");
    expect(columns.noiseDba?.name).toBe("noise_dba");
  });

  it("maps field kinds to column types", () => {
    expect(columns.maxGpuLength?.columnType).toBe("PgInteger");
    expect(columns.noiseDba?.columnType).toBe("PgDoublePrecision");
    expect(columns.unlocked?.columnType).toBe("PgBoolean");
    expect(columns.connectors?.columnType).toBe("PgJsonb");
  });

  it("stores enums as text columns", () => {
    expect(columns.socket?.columnType).toBe("PgText");
  });

  it("stores textArray as a native array, not jsonb", () => {
    expect(columns.outputs?.columnType).toBe("PgArray");
  });

  it("marks non-nullable fields NOT NULL", () => {
    expect(columns.maxGpuLength?.notNull).toBe(true);
    expect(columns.noiseDba?.notNull).toBe(false);
  });

  it("does not put relation fields in the parent table", () => {
    expect(columns.m2Slots).toBeUndefined();
  });
});

describe("toChildTables", () => {
  const children = toChildTables(example);

  function slotsTable() {
    const t = children.m2Slots;
    if (t === undefined) throw new Error("m2Slots child table was not generated");
    return t;
  }

  it("creates one table per relation field, named as declared", () => {
    expect(Object.keys(children)).toEqual(["m2Slots"]);
    expect(getTableName(slotsTable())).toBe("example_m2_slots");
  });

  it("carries part_id, position and its own confidence", () => {
    const cols = getTableColumns(slotsTable());
    expect(cols.partId?.name).toBe("part_id");
    expect(cols.position?.name).toBe("position");
    // Provenance is per-instance: one unverified slot must not taint the rest.
    expect(cols.confidence?.name).toBe("confidence");
    expect(cols.confidence?.notNull).toBe(true);
  });

  it("maps child field kinds and nullability", () => {
    const cols = getTableColumns(slotsTable());
    expect(cols.pcieGen?.columnType).toBe("PgInteger");
    expect(cols.pcieGen?.notNull).toBe(true);
    expect(cols.sharedWith?.name).toBe("shared_with");
    expect(cols.sharedWith?.columnType).toBe("PgArray");
    expect(cols.note?.notNull).toBe(false);
  });

  it("returns an empty object for a category with no relations", () => {
    const plain = defineCategory({
      id: "plain",
      label: "Plain",
      tableName: "plains",
      fields: { a: int({ label: "A", description: "a", unit: "x" }) },
    });
    expect(toChildTables(plain)).toEqual({});
  });
});
