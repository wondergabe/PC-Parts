import { describe, expect, expectTypeOf, it } from "vitest";
import { defineCategory } from "./category";
import type { InferSpec } from "./category";
import { int, numericArray } from "./fields";
import { toDrizzleTable } from "./to-drizzle";
import { toFacets } from "./to-facets";
import { toZod } from "./to-zod";

/**
 * `numericArray` exists because storing numbers as strings pushed a coercion
 * onto every call site that compares them.
 *
 * `case.radiatorSupport.sizes` and `motherboard.supportedSpeedsMts` held values
 * like "240" and "5600" in a `textArray`, so the engine had to wrap each
 * comparison in `String()` or `Number()`. That produced two real defects in P2 —
 * a numeric `includes` against a string array that silently never matched, and
 * an arithmetic sort over strings — and neither is the kind of mistake a
 * reviewer reliably spots.
 */
const sample = defineCategory({
  id: "sample",
  label: "Sample",
  tableName: "samples",
  fields: {
    sizesMm: numericArray({
      label: "Sizes",
      description: "Radiator lengths this position accepts.",
      unit: "mm",
      group: "Cooling",
    }),
    count: int({ label: "Count", description: "How many.", unit: "units", group: "Cooling" }),
  },
});

describe("numericArray", () => {
  it("declares its kind", () => {
    expect(sample.fields.sizesMm.kind).toBe("numericArray");
  });

  it("infers number[], not string[]", () => {
    expectTypeOf<InferSpec<typeof sample>["sizesMm"]>().toEqualTypeOf<number[]>();
  });

  it("validates as an array of numbers", () => {
    const schema = toZod(sample);
    expect(schema.safeParse({ sizesMm: [240, 360], count: 2 }).success).toBe(true);
    expect(schema.safeParse({ sizesMm: ["240"], count: 2 }).success).toBe(false);
  });

  it("becomes a native integer array column, not text", () => {
    const table = toDrizzleTable(sample);
    const column = Object.values(table).find((c) => c.name === "sizes_mm");
    expect(column?.getSQLType()).toContain("integer[]");
  });

  it("produces a range facet, since the values are ordered", () => {
    const facet = toFacets(sample).find((f) => f.field === "sizesMm");
    expect(facet?.type).toBe("range");
  });
});
