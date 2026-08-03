import type {
  AnyField,
  BoolField,
  EnumField,
  FloatField,
  IntField,
  JsonField,
  NumericArrayField,
  RelationField,
  ScalarField,
  TextArrayField,
  TextField,
} from "./fields";

export interface CategoryDef<F extends Record<string, AnyField> = Record<string, AnyField>> {
  /** Stable slug, e.g. "cpu". Used in URLs and as the part.category value. */
  id: string;
  /** Display name, e.g. "CPU". */
  label: string;
  /** Postgres table name, e.g. "cpus". */
  tableName: string;
  fields: F;
}

export function defineCategory<const F extends Record<string, AnyField>>(
  def: CategoryDef<F>,
): CategoryDef<F> {
  return def;
}

/**
 * Maps a single scalar field definition to the TypeScript type of its value.
 *
 * Order matters. `EnumField` and `TextArrayField` are checked before the
 * broader kinds because their `values` property would otherwise let a less
 * specific branch match first.
 */
export type ScalarType<F> = F extends EnumField<infer V>
  ? V
  : F extends TextArrayField<infer V>
    ? V[]
    : F extends NumericArrayField
      ? number[]
      : F extends JsonField<infer T>
        ? T
        : F extends IntField | FloatField
          ? number
          : F extends TextField
            ? string
            : F extends BoolField
              ? boolean
              : never;

/** Applies nullability to a scalar field's value type. */
type WithNull<F> = F extends { nullable: true } ? ScalarType<F> | null : ScalarType<F>;

/**
 * The row type of a `relation()` child table.
 *
 * `-readonly` is deliberate. The builders use `const` type parameters, which
 * make every key of a field definition readonly — correct for the definition,
 * wrong for the row it describes. Without the modifier, consumers receive
 * `{ readonly pcieGen: number }` and cannot construct or mutate a row.
 */
export type ChildRow<F extends Record<string, ScalarField>> = {
  -readonly [K in keyof F]: WithNull<F[K]>;
};

export type FieldType<F> = F extends RelationField ? ChildRow<F["fields"]>[] : ScalarType<F>;

/**
 * The row type for a category: every field, with nullable fields widened to
 * include null and relations expanded to arrays of their child row type.
 */
export type InferSpec<C extends CategoryDef> = {
  -readonly [K in keyof C["fields"]]: C["fields"][K] extends RelationField
    ? ChildRow<C["fields"][K]["fields"]>[]
    : WithNull<C["fields"][K]>;
};

/**
 * Field names that feed BLOCKER compatibility rules. These require VERIFIED
 * confidence for every part in the category, and are asserted by the P3
 * deploy gate.
 */
export function blockerFields(category: CategoryDef): string[] {
  return Object.entries(category.fields)
    .filter(([, field]) => field.blocker === true)
    .map(([name]) => name);
}
