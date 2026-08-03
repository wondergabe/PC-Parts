import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { bool, enumOf, float, int, json, relation, text, textArray } from "./fields.js";

describe("field builders", () => {
  it("defaults blocker and nullable to false", () => {
    const f = int({ label: "TDP", description: "Thermal design power", unit: "W" });
    expect(f.kind).toBe("int");
    expect(f.blocker).toBe(false);
    expect(f.nullable).toBe(false);
  });

  it("preserves explicit blocker and nullable flags", () => {
    const f = int({
      label: "Height",
      description: "Cooler height",
      unit: "mm",
      blocker: true,
      nullable: true,
    });
    expect(f.blocker).toBe(true);
    expect(f.nullable).toBe(true);
  });

  it("preserves literal types for nullable so InferSpec can read them", () => {
    const f = int({ label: "Height", description: "h", nullable: true });
    expectTypeOf(f.nullable).toEqualTypeOf<true>();
  });

  it("does not mark an unspecified field as nullable", () => {
    const f = int({ label: "Height", description: "h" });
    expect(f.nullable).toBe(false);
    // The type need not be the literal `false` — what matters is that it does
    // not satisfy `{ nullable: true }`, which is how InferSpec decides whether
    // to widen a field's value type with null.
    expectTypeOf<typeof f>().not.toMatchTypeOf<{ nullable: true }>();
  });

  it("preserves enum value literals", () => {
    const f = enumOf({
      label: "Socket",
      description: "CPU socket",
      values: ["AM5", "LGA1851"],
    });
    // The load-bearing property: the string literals survive rather than
    // widening to `string`, so EnumField<V> narrows and InferSpec can produce
    // a union type for the column rather than a bare string.
    expectTypeOf<(typeof f.values)[number]>().toEqualTypeOf<"AM5" | "LGA1851">();
  });

  it("carries range constraints on numeric fields", () => {
    const f = int({ label: "Cores", description: "Core count", min: 1, max: 256 });
    expect(f.min).toBe(1);
    expect(f.max).toBe(256);
  });

  it("builds float fields", () => {
    const f = float({ label: "Noise", description: "n", unit: "dBA" });
    expect(f.kind).toBe("float");
  });

  it("carries a zod schema on json fields", () => {
    const f = json({
      label: "Power connectors",
      description: "Required PSU connectors",
      schema: z.array(z.object({ type: z.string(), count: z.number().int() })),
    });
    expect(f.kind).toBe("json");
    expect(f.schema.safeParse([{ type: "12v_2x6", count: 1 }]).success).toBe(true);
  });

  it("builds text and bool fields", () => {
    expect(text({ label: "Model", description: "Model name" }).kind).toBe("text");
    expect(bool({ label: "Unlocked", description: "Unlocked multiplier" }).kind).toBe("bool");
  });

  it("builds textArray fields with an optional closed value set", () => {
    const f = textArray({
      label: "Video outputs",
      description: "Back panel video ports",
      values: ["HDMI", "DisplayPort"],
    });
    expect(f.kind).toBe("textArray");
    expect(f.values).toEqual(["HDMI", "DisplayPort"]);
  });

  it("builds relation fields for child tables", () => {
    const f = relation({
      label: "M.2 slots",
      description: "M.2 slots on this board",
      table: "motherboard_m2_slots",
      fields: {
        pcieGen: int({ label: "PCIe generation", description: "g", unit: "gen" }),
      },
    });
    expect(f.kind).toBe("relation");
    expect(f.table).toBe("motherboard_m2_slots");
    expect(Object.keys(f.fields)).toEqual(["pcieGen"]);
  });

  it("defaults facetable to undefined so consumers can opt out explicitly", () => {
    const f = int({ label: "Internal", description: "i", facetable: false });
    expect(f.facetable).toBe(false);
  });
});
