import { CATEGORIES, type CategoryDef, blockerFields, toSnakeCase } from "@anvil/schema";
import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CHILD_TABLES, SPEC_TABLES } from "./schema";

function specTable(id: string) {
  const table = SPEC_TABLES[id];
  if (table === undefined) throw new Error(`no spec table for ${id}`);
  return table;
}

describe("SPEC_TABLES", () => {
  it("exposes a table for every category", () => {
    expect(Object.keys(SPEC_TABLES).sort()).toEqual(Object.keys(CATEGORIES).sort());
  });

  it("names each table from its category definition", () => {
    expect(getTableName(specTable("cpu"))).toBe("cpus");
    expect(getTableName(specTable("case"))).toBe("cases");
    expect(getTableName(specTable("memory"))).toBe("memory_kits");
  });

  it("gives every scalar blocker field a column named in snake_case", () => {
    for (const [id, definition] of Object.entries(CATEGORIES)) {
      const category: CategoryDef = definition;
      const columns = getTableColumns(specTable(id));
      for (const field of blockerFields(category)) {
        // Relation blocker fields live in child tables, not this one.
        if (category.fields[field]?.kind === "relation") continue;
        const column = columns[field];
        expect(column, `${id}.${field} has no column`).toBeDefined();
        expect(column?.name).toBe(toSnakeCase(field));
      }
    }
  });
});

describe("CHILD_TABLES", () => {
  it("creates a table for every relation field across all categories", () => {
    const expected = Object.values(CATEGORIES).flatMap((c) =>
      Object.values(c.fields)
        .filter((f) => f.kind === "relation")
        .map((f) => (f as { table: string }).table),
    );
    const actual = Object.values(CHILD_TABLES).map((t) => getTableName(t));
    expect(actual.sort()).toEqual(expected.sort());
  });

  it("gives the M.2 slot table its own confidence column", () => {
    const table = CHILD_TABLES.motherboard_m2_slots;
    if (table === undefined) throw new Error("motherboard_m2_slots was not generated");
    const columns = getTableColumns(table);
    expect(columns.confidence?.notNull).toBe(true);
    expect(columns.partId?.name).toBe("part_id");
    expect(columns.protocols?.columnType).toBe("PgArray");
  });

  it("gives every child table a distinct name", () => {
    const names = Object.values(CHILD_TABLES).map((t) => getTableName(t));
    expect(new Set(names).size).toBe(names.length);
  });
});
