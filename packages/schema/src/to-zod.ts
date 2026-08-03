import { z } from "zod";
import type { CategoryDef } from "./category";
import type { AnyField, ScalarField } from "./fields";

function scalarToZod(field: ScalarField): z.ZodTypeAny {
  let base: z.ZodTypeAny;

  switch (field.kind) {
    case "int": {
      let s = z.number().int();
      if (field.min !== undefined) s = s.min(field.min);
      if (field.max !== undefined) s = s.max(field.max);
      base = s;
      break;
    }
    case "float": {
      let s = z.number();
      if (field.min !== undefined) s = s.min(field.min);
      if (field.max !== undefined) s = s.max(field.max);
      base = s;
      break;
    }
    case "text": {
      let s = z.string();
      if (field.maxLength !== undefined) s = s.max(field.maxLength);
      base = s;
      break;
    }
    case "bool":
      base = z.boolean();
      break;
    case "enum":
      base = z.enum(field.values as [string, ...string[]]);
      break;
    case "textArray":
      // A declared value set is a closed vocabulary; without one, any string.
      base = z.array(
        field.values === undefined ? z.string() : z.enum(field.values as [string, ...string[]]),
      );
      break;
    case "numericArray":
      base = z.array(z.number().int());
      break;
    case "json":
      base = field.schema;
      break;
  }

  return field.nullable ? base.nullable() : base;
}

function fieldToZod(field: AnyField): z.ZodTypeAny {
  if (field.kind === "relation") {
    const shape: z.ZodRawShape = {};
    for (const [name, child] of Object.entries(field.fields)) {
      shape[name] = scalarToZod(child);
    }
    return z.array(z.object(shape));
  }
  return scalarToZod(field);
}

/**
 * Builds a runtime validator for one category's spec row.
 *
 * Consumed by P3's spec extraction pipeline as the LLM extraction target and
 * by P4's ingestion, so its range and enum constraints are the first line of
 * defence against bad data reaching the catalog.
 */
export function toZod(category: CategoryDef): z.ZodObject<z.ZodRawShape> {
  const shape: z.ZodRawShape = {};
  for (const [name, field] of Object.entries(category.fields)) {
    shape[name] = fieldToZod(field);
  }
  return z.object(shape);
}
