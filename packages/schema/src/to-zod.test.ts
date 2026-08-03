import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineCategory } from "./category.js";
import { bool, enumOf, int, json, relation, text, textArray } from "./fields.js";
import { toZod } from "./to-zod.js";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5", "LGA1851"] }),
    cores: int({ label: "Cores", description: "c", unit: "cores", min: 1, max: 256 }),
    l3CacheKb: int({ label: "L3", description: "l", unit: "KB", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "cn" }),
    outputs: textArray({ label: "Outputs", description: "o", values: ["HDMI", "DisplayPort"] }),
    tags: textArray({ label: "Tags", description: "t" }),
    connectors: json({
      label: "Connectors",
      description: "c",
      schema: z.array(z.object({ type: z.string(), count: z.number().int() })),
    }),
    m2Slots: relation({
      label: "M.2 slots",
      description: "m",
      table: "example_m2_slots",
      fields: {
        pcieGen: int({ label: "Gen", description: "g", unit: "gen", min: 3, max: 6 }),
        note: text({ label: "Note", description: "n", nullable: true }),
      },
    }),
  },
});

const schema = toZod(example);

const valid = {
  socket: "AM5",
  cores: 8,
  l3CacheKb: 32768,
  unlocked: true,
  codename: "Granite Ridge",
  outputs: ["HDMI"],
  tags: ["anything", "goes"],
  connectors: [{ type: "eps8", count: 2 }],
  m2Slots: [{ pcieGen: 5, note: null }],
};

describe("toZod", () => {
  it("accepts a valid row", () => {
    const result = schema.safeParse(valid);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it("accepts null only for nullable fields", () => {
    expect(schema.safeParse({ ...valid, l3CacheKb: null }).success).toBe(true);
    expect(schema.safeParse({ ...valid, cores: null }).success).toBe(false);
  });

  it("rejects values outside declared ranges", () => {
    expect(schema.safeParse({ ...valid, cores: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, cores: 257 }).success).toBe(false);
  });

  it("rejects non-integers for int fields", () => {
    expect(schema.safeParse({ ...valid, cores: 8.5 }).success).toBe(false);
  });

  it("rejects values outside the enum", () => {
    expect(schema.safeParse({ ...valid, socket: "AM4" }).success).toBe(false);
  });

  it("validates json fields against their own schema", () => {
    expect(schema.safeParse({ ...valid, connectors: [{ type: "eps8" }] }).success).toBe(false);
  });

  it("constrains a textArray that declares values, and allows any string otherwise", () => {
    expect(schema.safeParse({ ...valid, outputs: ["VGA"] }).success).toBe(false);
    expect(schema.safeParse({ ...valid, tags: ["literally anything"] }).success).toBe(true);
  });

  it("validates relation rows, including their own constraints", () => {
    expect(schema.safeParse({ ...valid, m2Slots: [{ pcieGen: 2, note: null }] }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...valid, m2Slots: [{ note: null }] }).success).toBe(false);
    expect(schema.safeParse({ ...valid, m2Slots: [] }).success).toBe(true);
  });
});
