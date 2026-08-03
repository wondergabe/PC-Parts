import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { type InferSpec, blockerFields, defineCategory } from "./category.js";
import { bool, enumOf, int, json, relation, text, textArray } from "./fields.js";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({
      label: "Socket",
      description: "s",
      values: ["AM5", "LGA1851"],
      blocker: true,
    }),
    tdpW: int({ label: "TDP", description: "t", unit: "W", blocker: true }),
    l3CacheKb: int({ label: "L3", description: "l", unit: "KB", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "c" }),
    displayOutputs: textArray({ label: "Outputs", description: "o" }),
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
        pcieGen: int({ label: "Gen", description: "g", unit: "gen" }),
        sharedWith: textArray({ label: "Shared with", description: "s" }),
        note: text({ label: "Note", description: "n", nullable: true }),
      },
    }),
  },
});

describe("defineCategory", () => {
  it("returns the definition unchanged", () => {
    expect(example.id).toBe("example");
    expect(example.tableName).toBe("examples");
    expect(Object.keys(example.fields)).toEqual([
      "socket",
      "tdpW",
      "l3CacheKb",
      "unlocked",
      "codename",
      "displayOutputs",
      "connectors",
      "m2Slots",
    ]);
  });
});

describe("InferSpec", () => {
  type Row = InferSpec<typeof example>;

  it("narrows enums to a union of their literals", () => {
    expectTypeOf<Row["socket"]>().toEqualTypeOf<"AM5" | "LGA1851">();
  });

  it("maps int to number and bool to boolean", () => {
    expectTypeOf<Row["tdpW"]>().toEqualTypeOf<number>();
    expectTypeOf<Row["unlocked"]>().toEqualTypeOf<boolean>();
  });

  it("maps text to string", () => {
    expectTypeOf<Row["codename"]>().toEqualTypeOf<string>();
  });

  it("widens nullable fields with null", () => {
    expectTypeOf<Row["l3CacheKb"]>().toEqualTypeOf<number | null>();
  });

  it("maps textArray to an array of strings", () => {
    expectTypeOf<Row["displayOutputs"]>().toEqualTypeOf<string[]>();
  });

  it("takes the json field's type from its zod schema", () => {
    expectTypeOf<Row["connectors"]>().toEqualTypeOf<{ type: string; count: number }[]>();
  });

  it("maps a relation to an array of its child row type", () => {
    expectTypeOf<Row["m2Slots"]>().toEqualTypeOf<
      { pcieGen: number; sharedWith: string[]; note: string | null }[]
    >();
  });
});

describe("blockerFields", () => {
  it("lists only fields flagged as blocker", () => {
    expect(blockerFields(example)).toEqual(["socket", "tdpW"]);
  });

  it("returns an empty list when nothing is flagged", () => {
    const plain = defineCategory({
      id: "plain",
      label: "Plain",
      tableName: "plains",
      fields: { a: int({ label: "A", description: "a", unit: "x" }) },
    });
    expect(blockerFields(plain)).toEqual([]);
  });
});
