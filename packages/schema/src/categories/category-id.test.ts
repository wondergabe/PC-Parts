import { describe, expectTypeOf, it } from "vitest";
import type { CategoryDef } from "../category";
import type { CATEGORIES, CategoryId } from "./index";

/**
 * `CategoryId` is the discriminant every downstream package keys off — P2's
 * `Build` slots and `FieldRef`, P1.9's `SPEC_TABLES`, P3's extraction map.
 *
 * It was declared as `keyof typeof CATEGORIES`, which is only useful if
 * `CATEGORIES` keeps its literal keys. Annotating it `Record<string, CategoryDef>`
 * widened `keyof` to `string`, so `CategoryId` accepted any string at all and
 * every consumer lost the exhaustiveness checking it was written to provide.
 *
 * These assertions are type-level, so `pnpm test` cannot enforce them —
 * vitest strips types and runs the JavaScript. Only `pnpm typecheck` does.
 */
describe("CategoryId", () => {
  it("is the exact union of the eight MVP categories", () => {
    expectTypeOf<CategoryId>().toEqualTypeOf<
      "cpu" | "gpu" | "motherboard" | "memory" | "storage" | "psu" | "case" | "cooler"
    >();
  });

  it("still types every entry in CATEGORIES as a category definition", () => {
    expectTypeOf<(typeof CATEGORIES)[CategoryId]>().toMatchTypeOf<CategoryDef>();
  });
});
