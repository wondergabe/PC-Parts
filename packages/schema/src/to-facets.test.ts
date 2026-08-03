import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineCategory } from "./category.js";
import { bool, enumOf, int, json, relation, text, textArray } from "./fields.js";
import { toFacets } from "./to-facets.js";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5", "LGA1851"] }),
    tdpW: int({ label: "TDP", description: "t", unit: "W" }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "c" }),
    outputs: textArray({ label: "Outputs", description: "o", values: ["HDMI", "DisplayPort"] }),
    tags: textArray({ label: "Tags", description: "t" }),
    connectors: json({ label: "Connectors", description: "c", schema: z.array(z.string()) }),
    internalId: int({ label: "Internal", description: "i", unit: "x", facetable: false }),
    m2Slots: relation({
      label: "M.2 slots",
      description: "m",
      table: "example_m2_slots",
      fields: { pcieGen: int({ label: "Gen", description: "g", unit: "gen" }) },
    }),
  },
});

const facets = toFacets(example);
const fields = facets.map((f) => f.field);

describe("toFacets", () => {
  it("makes numeric fields ranges, carrying the unit", () => {
    expect(facets).toContainEqual({ field: "tdpW", label: "TDP", unit: "W", type: "range" });
  });

  it("makes enum fields selects, carrying the values", () => {
    expect(facets).toContainEqual({
      field: "socket",
      label: "Socket",
      type: "select",
      values: ["AM5", "LGA1851"],
    });
  });

  it("makes bool fields toggles", () => {
    expect(facets).toContainEqual({ field: "unlocked", label: "Unlocked", type: "toggle" });
  });

  it("makes a textArray with a closed value set a multi-select", () => {
    expect(facets).toContainEqual({
      field: "outputs",
      label: "Outputs",
      type: "multiselect",
      values: ["HDMI", "DisplayPort"],
    });
  });

  it("excludes a textArray with no declared values — nothing to offer as options", () => {
    expect(fields).not.toContain("tags");
  });

  it("excludes text, json and relation fields", () => {
    expect(fields).not.toContain("codename");
    expect(fields).not.toContain("connectors");
    expect(fields).not.toContain("m2Slots");
  });

  it("respects facetable: false", () => {
    expect(fields).not.toContain("internalId");
  });

  it("preserves declaration order", () => {
    expect(fields).toEqual(["socket", "tdpW", "unlocked", "outputs"]);
  });
});
