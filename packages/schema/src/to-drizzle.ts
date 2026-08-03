import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text as pgText,
  uuid,
} from "drizzle-orm/pg-core";
import type { CategoryDef } from "./category";
import type { ScalarField } from "./fields";
import { toSnakeCase } from "./naming";

/*
 * Drizzle's column builders are not expressible as a single union without
 * losing their chained-method types. This alias stays confined to this module
 * and appears in no exported signature.
 */
// biome-ignore lint/suspicious/noExplicitAny: see comment above
type ColumnBuilder = any;

function fieldToColumn(name: string, field: ScalarField): ColumnBuilder {
  const column = toSnakeCase(name);

  switch (field.kind) {
    case "int":
      return integer(column);
    case "float":
      return doublePrecision(column);
    case "text":
    case "enum":
      return pgText(column);
    case "textArray":
      // Native text[], not jsonb — queryable with the @> containment operator.
      return pgText(column).array();
    case "numericArray":
      // Native integer[], so ordering and containment are real SQL operations
      // rather than string comparisons.
      return integer(column).array();
    case "bool":
      return boolean(column);
    case "json":
      return jsonb(column);
  }
}

/**
 * Builds the Postgres table for one category's scalar spec fields.
 *
 * Relation fields are excluded — they live in their own tables, see
 * `toChildTables`.
 */
export function toDrizzleTable(category: CategoryDef) {
  const columns: Record<string, ColumnBuilder> = {
    partId: uuid("part_id").primaryKey(),
  };

  for (const [name, field] of Object.entries(category.fields)) {
    if (field.kind === "relation") continue;
    const column = fieldToColumn(name, field);
    columns[name] = field.nullable ? column : column.notNull();
  }

  // Long-tail attributes that don't warrant a typed column.
  columns.extra = jsonb("extra");

  return pgTable(category.tableName, columns);
}

/**
 * Child tables for a category's `relation()` fields.
 *
 * Every child row carries its own `confidence`, because provenance is
 * per-field and per-instance. This is what a `jsonb` array cannot express:
 * one unverified M.2 slot among four must not make the other three
 * unverified, nor hide behind a single array-level value that confidence
 * gating would read as VERIFIED.
 */
export function toChildTables(category: CategoryDef): Record<string, ReturnType<typeof pgTable>> {
  const tables: Record<string, ReturnType<typeof pgTable>> = {};

  for (const [name, field] of Object.entries(category.fields)) {
    if (field.kind !== "relation") continue;

    const columns: Record<string, ColumnBuilder> = {
      id: uuid("id").primaryKey(),
      partId: uuid("part_id").notNull(),
      // Stable ordering: slot 0 is slot 0 across every read.
      position: integer("position").notNull(),
      confidence: pgText("confidence").notNull(),
    };

    for (const [childName, childField] of Object.entries(field.fields)) {
      const column = fieldToColumn(childName, childField);
      columns[childName] = childField.nullable ? column : column.notNull();
    }

    tables[name] = pgTable(field.table, columns);
  }

  return tables;
}
