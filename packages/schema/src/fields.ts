import type { ZodType } from "zod";

/** Whether a field's value has been confirmed against a manufacturer source. */
export type Confidence = "VERIFIED" | "EXTRACTED" | "INFERRED";

export interface FieldMeta {
  /** Human-readable name shown in the UI. */
  label: string;
  /** Plain-language explanation shown in the "what does this mean?" tooltip. */
  description: string;
  /** Unit symbol, e.g. "mm", "W", "MHz". Units are never implied by the name. */
  unit?: string;
  /** Display grouping on the part detail page, e.g. "Physical", "Power". */
  group?: string;
  /** True if this field feeds a BLOCKER compatibility rule. */
  blocker?: boolean;
  /** True if the value may be absent for some parts in this category. */
  nullable?: boolean;
  /** Set false to exclude an otherwise-facetable field from browse filters. */
  facetable?: boolean;
}

export interface NumericMeta extends FieldMeta {
  min?: number;
  max?: number;
}

/**
 * Resolves a field's optional input flags into required ones.
 *
 * `blocker` and `nullable` are optional when *authoring* a field and always
 * present once built, because the builders apply defaults. An interface
 * cannot extend both shapes — `blocker?: boolean` and `blocker: boolean` are
 * not identical, which is a compile error — so the flags are stripped and
 * re-added rather than inherited twice.
 */
type WithFlags<T> = Omit<T, "blocker" | "nullable"> & {
  blocker: boolean;
  nullable: boolean;
};

export type IntField = WithFlags<NumericMeta> & { kind: "int" };
export type FloatField = WithFlags<NumericMeta> & { kind: "float" };
export type TextField = WithFlags<FieldMeta> & { kind: "text"; maxLength?: number };
export type BoolField = WithFlags<FieldMeta> & { kind: "bool" };
export type EnumField<V extends string = string> = WithFlags<FieldMeta> & {
  kind: "enum";
  values: readonly V[];
};
export type JsonField<T = unknown> = WithFlags<FieldMeta> & {
  kind: "json";
  schema: ZodType<T>;
};

/**
 * A Postgres native array column, e.g. `text[]`. Queryable with the `@>`
 * containment operator, unlike an array buried in jsonb.
 */
export type TextArrayField<V extends string = string> = WithFlags<FieldMeta> & {
  kind: "textArray";
  /** Optional closed value set, validated in Zod and used for facets. */
  values?: readonly V[];
};

/**
 * A Postgres native `integer[]` column.
 *
 * Use this rather than `textArray` whenever the values are numbers the engine
 * compares or orders. Holding them as strings pushes a `String()` or `Number()`
 * coercion onto every call site, and a numeric `includes` against a string
 * array silently never matches — a defect that compiles and reads correctly.
 */
export type NumericArrayField = WithFlags<NumericMeta> & {
  kind: "numericArray";
};

/** Fields valid inside a child table — everything except another relation. */
export type ScalarField =
  | IntField
  | FloatField
  | TextField
  | BoolField
  | EnumField
  | TextArrayField
  | NumericArrayField
  | JsonField;

/**
 * A one-to-many child table. Use this — never `json()` — for repeating
 * structures the compatibility engine queries: M.2 slots, PCIe slots, power
 * connectors, radiator mounts.
 *
 * Two reasons this is not a `jsonb` array:
 *   1. The rules filter and join on these fields. That is the entire reason
 *      typed tables were chosen over EAV; putting them in JSON gives the
 *      drawback back.
 *   2. Provenance is per-field and per-instance. A jsonb array carries one
 *      confidence value for the whole array, so a single unverified slot
 *      cannot be represented — and gating silently treats the whole array
 *      as verified.
 */
export interface RelationField extends FieldMeta {
  kind: "relation";
  /** Child table name, e.g. "motherboard_m2_slots". */
  table: string;
  /** Columns of the child table. Nested relations are not permitted. */
  fields: Record<string, ScalarField>;
}

export type AnyField = ScalarField | RelationField;

const defaults = { blocker: false, nullable: false } as const;

/*
 * Every builder declares its return type as `<FieldType> & O` and takes a
 * `const` type parameter. Both were verified by deliberately removing them
 * and watching `pnpm typecheck` fail.
 *
 * The explicit `& O` return type cannot be replaced by letting TypeScript
 * infer from the spread. Over a generic `O` the compiler cannot evaluate the
 * spread eagerly, so it produces an intersection rather than an override and
 * `blocker: false & true` reduces to `never`. Intersecting with the field
 * type works because its `blocker` and `nullable` are plain `boolean`, and
 * `boolean & true` is `true`.
 *
 * The `const` parameter is what keeps value arrays from widening. Without it
 * `enumOf({ values: ["AM5", "LGA1851"] })` infers `string[]`, EnumField<V>
 * stops narrowing, and InferSpec produces a bare `string` column instead of
 * a union. It is not required for the boolean flags — the `& O` intersection
 * already preserves those — but it is applied uniformly so a future value
 * array cannot silently lose its literals.
 */

export function int<const O extends NumericMeta>(o: O): IntField & O {
  return { kind: "int", ...defaults, ...o } as IntField & O;
}

export function float<const O extends NumericMeta>(o: O): FloatField & O {
  return { kind: "float", ...defaults, ...o } as FloatField & O;
}

export function text<const O extends FieldMeta & { maxLength?: number }>(o: O): TextField & O {
  return { kind: "text", ...defaults, ...o } as TextField & O;
}

export function bool<const O extends FieldMeta>(o: O): BoolField & O {
  return { kind: "bool", ...defaults, ...o } as BoolField & O;
}

export function enumOf<const O extends FieldMeta & { values: readonly string[] }>(
  o: O,
): EnumField<O["values"][number]> & O {
  return { kind: "enum", ...defaults, ...o } as EnumField<O["values"][number]> & O;
}

export function textArray<const O extends FieldMeta & { values?: readonly string[] }>(
  o: O,
): TextArrayField & O {
  return { kind: "textArray", ...defaults, ...o } as TextArrayField & O;
}

export function numericArray<const O extends NumericMeta>(o: O): NumericArrayField & O {
  return { kind: "numericArray", ...defaults, ...o } as NumericArrayField & O;
}

export function json<const O extends FieldMeta & { schema: ZodType<unknown> }>(
  o: O,
): JsonField<O["schema"] extends ZodType<infer T> ? T : never> & O {
  return { kind: "json", ...defaults, ...o } as JsonField<
    O["schema"] extends ZodType<infer T> ? T : never
  > &
    O;
}

/**
 * Note the return type is `O & { kind }`, not `RelationField & O` like every
 * other builder. `RelationField.fields` is declared `Record<string,
 * ScalarField>`, and intersecting with that drags its index signature into
 * the result — so `ChildRow` would map over `string` instead of the actual
 * field names and every child column would resolve to `never`. Returning
 * `O` directly keeps the concrete field shape.
 */
export function relation<const O extends Omit<RelationField, "kind">>(
  o: O,
): O & { kind: "relation" } {
  return { kind: "relation", ...o } as O & { kind: "relation" };
}
