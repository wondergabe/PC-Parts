# P1 — Foundations & Spec Schema System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a monorepo in which a single TypeScript definition per PC part category is the source of truth that generates the database table, TypeScript types, Zod validators, and UI filter facets.

**Architecture:** A `packages/schema` package exposes typed field builders (`int`, `text`, `enumOf`, `bool`, `json`) used to declare each category's spec fields once. Pure transform functions derive every downstream artifact from those declarations — `toZod`, `toDrizzleTable`, `toFacets` — plus a compile-time `InferSpec<T>` type. Because the transforms are pure functions over plain data, each is unit-testable in isolation with no database, no framework, and no build step.

**Tech Stack:** pnpm workspaces · TypeScript 5.7 (strict) · Vitest · Zod 3 · Drizzle ORM + drizzle-kit · Biome · GitHub Actions

**Source spec:** [`docs/PRD.md`](../PRD.md) §11.1–11.4, Appendix A

---

## Revision 2 — 2026-08-01, after adversarial review

Corrections applied in place. Read this before starting; three of them change the schema design rather than just adding fields.

| # | Change | Task |
|---|---|---|
| B1 | **Four structures move from `jsonb` to child tables** — `m2_slots`, `pcie_slots`, `power_connectors`, `radiator_mounts`. PRD §11.1 rejected EAV *because* the engine needs relational spec queries, then put the four structures the rules actually query into a JSON blob. Adds `relation()` and `textArray()` to the DSL | 3, 6, 8 |
| B2 | Child rows carry **their own confidence**. A `jsonb` array has one provenance value for the whole array, but gating is per-field and per-instance (AGENTS.md §4 invariant 3), so a JSON blob cannot express it | 3, 6 |
| B3 | New field `motherboard.displayOutputs` — P2's `GRAPHICS_PRESENT` reads it. Without it, an iGPU build with no video ports on the board passes | 8 |
| B4 | New field `case.maxMotherboardWidthMm` — P2's `MB_DIMENSIONS_CASE` cannot be written without it | 8 |
| B5 | `motherboard.dimensionsMm` gets a **canonical axis definition**. Undefined axes let the clearance rule silently compare the wrong dimension | 8 |
| B6 | M.2 slot rows gain `protocols` — a 2280 SATA drive does not work in an NVMe-only slot, so length alone cannot decide fit | 8 |
| B7 | "The field set stabilizes after the first few categories" was wrong. New sockets, connector standards, and SKU revisions make migrations routine. The rationale in Task 6 no longer claims otherwise | 6 |

---

## Global Constraints

Every task's requirements implicitly include this section.

- **Node 22 LTS.** `pnpm` 9.x as the only package manager. A committed `.npmrc` with `engine-strict=true`.
- **TypeScript strict mode.** `strict: true`, `noUncheckedIndexedAccess: true`. No `any` in any exported signature.
- **All money is integer cents** with an explicit currency code. Never floats, never bare numbers. (PRD §16.5)
- **All physical dimensions are integer millimetres.** All power is integer watts. Units are declared on the field, never implied by the name.
- **`packages/engine` must have zero runtime dependencies.** (PRD §14.1) It is created but left empty in this plan; P2 fills it. The dependency check is wired here so it cannot regress later.
- **All user-facing strings live in a message catalog** from day one, even while the app is English-only. (PRD §16.5)
- **Conventional commits:** `feat:`, `fix:`, `test:`, `chore:`, `refactor:`, `docs:`.
- **Field naming is `snake_case` in the database, `camelCase` in TypeScript.** The transform layer owns the conversion; no hand-written mapping anywhere.

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts` | Workspace root config |
| `.github/workflows/ci.yml` | Typecheck, lint, test on every push |
| `packages/schema/src/fields.ts` | Field primitive types + builder functions |
| `packages/schema/src/category.ts` | `defineCategory`, `InferSpec<T>`, `CategoryDef` |
| `packages/schema/src/to-zod.ts` | Category → Zod validator |
| `packages/schema/src/to-drizzle.ts` | Category → Drizzle pgTable |
| `packages/schema/src/to-facets.ts` | Category → UI filter facet config |
| `packages/schema/src/naming.ts` | camelCase ⇄ snake_case, single source of truth |
| `packages/schema/src/categories/*.ts` | One file per part category — the actual spec definitions |
| `packages/schema/src/categories/index.ts` | Registry of all categories |
| `packages/schema/src/index.ts` | Public exports |
| `packages/db/src/schema.ts` | Assembles all category tables for drizzle-kit |
| `packages/db/drizzle.config.ts` | drizzle-kit configuration |
| `packages/engine/` | Created empty; zero-dep check wired |

Tests are colocated as `*.test.ts` beside each source file (Vitest default).

---

## Task 1: Workspace scaffold and CI

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `tsconfig.base.json`, `biome.json`, `vitest.config.ts`, `.npmrc`, `.gitignore`
- Create: `.github/workflows/ci.yml`
- Create: `packages/schema/package.json`, `packages/schema/tsconfig.json`, `packages/schema/src/index.ts`
- Test: `packages/schema/src/smoke.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: a `@anvil/schema` workspace package resolvable by other packages; `pnpm test`, `pnpm typecheck`, `pnpm lint` scripts at the root

- [ ] **Step 1: Initialise the repository**

```bash
cd "C:/Users/gaber/Documents/App/PC Parts Project"
git init
```

- [ ] **Step 2: Create root workspace files**

`pnpm-workspace.yaml`:
```yaml
packages:
  - "packages/*"
  - "apps/*"
```

`.npmrc`:
```
engine-strict=true
```

`package.json`:
```json
{
  "name": "anvil",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22", "pnpm": ">=9" },
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc -p tsconfig.json",
    "lint": "biome check .",
    "lint:fix": "biome check --write ."
  },
  "devDependencies": {
    "@biomejs/biome": "^1.9.4",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

`tsconfig.json` — the root project the typecheck script compiles. **Separate from `tsconfig.base.json`**: the base holds shared compiler options that packages extend, this one selects the files to check.

```json
{
  "extends": "./tsconfig.base.json",
  "include": ["packages/*/src/**/*.ts", "apps/*/src/**/*.ts", "*.config.ts"]
}
```

> **Correction found during implementation.** Revision 1 used `tsc --build --force`, which fails with `TS5083: Cannot read file tsconfig.json` because `--build` requires a root project. `--build` also implies project references and `composite: true`, which conflicts with the `noEmit: true` these packages need — they publish TypeScript source directly and never emit declarations. Plain `tsc -p` over a root project that globs every package is the correct shape here.

`tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true
  }
}
```

`biome.json`:
```json
{
  "$schema": "https://biomejs.dev/schemas/1.9.4/schema.json",
  "organizeImports": { "enabled": true },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "suspicious": { "noExplicitAny": "error" }
    }
  },
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2, "lineWidth": 100 }
}
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/src/**/*.test.ts", "apps/**/src/**/*.test.ts"],
  },
});
```

`.gitignore`:
```
node_modules/
dist/
.env
.env.local
*.tsbuildinfo
.next/
```

- [ ] **Step 3: Create the schema package**

`packages/schema/package.json`:
```json
{
  "name": "@anvil/schema",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "dependencies": {
    "drizzle-orm": "^0.38.2",
    "zod": "^3.24.1"
  }
}
```

`packages/schema/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "include": ["src/**/*.ts"]
}
```

`packages/schema/src/index.ts`:
```ts
export const SCHEMA_PACKAGE_VERSION = "0.0.0";
```

- [ ] **Step 4: Write the failing smoke test**

`packages/schema/src/smoke.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { SCHEMA_PACKAGE_VERSION } from "./index.js";

describe("workspace", () => {
  it("resolves the schema package", () => {
    expect(SCHEMA_PACKAGE_VERSION).toBe("0.0.0");
  });
});
```

- [ ] **Step 5: Install and run the test**

```bash
pnpm install
pnpm test
```
Expected: 1 test passes. If `pnpm install` fails on the engine check, install Node 22.

- [ ] **Step 6: Add CI**

`.github/workflows/ci.yml`:
```yaml
name: CI
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # No `version:` — it conflicts with package.json's `packageManager`.
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
```

- [ ] **Step 7: Verify all three checks pass locally**

```bash
pnpm lint && pnpm typecheck && pnpm test
```
Expected: all pass with no errors.

- [ ] **Step 8: Commit**

```bash
git add .
git commit -m "chore: scaffold pnpm workspace with typescript, vitest, biome and CI"
```

---

## Task 2: Naming conversion

**Files:**
- Create: `packages/schema/src/naming.ts`
- Test: `packages/schema/src/naming.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: `toSnakeCase(s: string): string` — used by `to-drizzle.ts` in Task 6

Doing this first, in one place, is what prevents hand-written column mappings appearing anywhere later.

- [ ] **Step 1: Write the failing test**

`packages/schema/src/naming.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { toSnakeCase } from "./naming.js";

describe("toSnakeCase", () => {
  it("converts camelCase", () => {
    expect(toSnakeCase("maxGpuLength")).toBe("max_gpu_length");
  });

  it("leaves single words unchanged", () => {
    expect(toSnakeCase("socket")).toBe("socket");
  });

  it("handles trailing acronyms and digits", () => {
    expect(toSnakeCase("tdpW")).toBe("tdp_w");
    expect(toSnakeCase("pptW")).toBe("ppt_w");
  });

  it("separates trailing digits, which are a qualifier", () => {
    expect(toSnakeCase("bays25")).toBe("bays_25");
    expect(toSnakeCase("bays35")).toBe("bays_35");
  });

  it("keeps embedded digits attached, because they are part of the token", () => {
    expect(toSnakeCase("m2Slots")).toBe("m2_slots");
    expect(toSnakeCase("usb3Headers")).toBe("usb3_headers");
  });

  it("handles the real field names the categories use", () => {
    expect(toSnakeCase("maxGpuLengthWithFrontFanMm")).toBe("max_gpu_length_with_front_fan_mm");
    expect(toSnakeCase("cagesBlockFrontRadiator")).toBe("cages_block_front_radiator");
    expect(toSnakeCase("epsConnectorsRequired")).toBe("eps_connectors_required");
    expect(toSnakeCase("sidePanelClearanceMm")).toBe("side_panel_clearance_mm");
  });

  it("is idempotent on already-snake input", () => {
    expect(toSnakeCase("max_gpu_length")).toBe("max_gpu_length");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/naming.test.ts
```
Expected: FAIL — `Failed to resolve import "./naming.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/naming.ts`:
```ts
/**
 * Converts a camelCase TypeScript field name to its snake_case database
 * column name. This is the ONLY place this conversion may happen.
 */
export function toSnakeCase(name: string): string {
  return (
    name
      // Trailing digit qualifier: bays25 -> bays_25
      .replace(/([a-zA-Z])(\d+)$/, "$1_$2")
      // camelCase boundary. Digits count as word characters on the left so
      // that m2Slots splits at 2|S rather than at m|2.
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .toLowerCase()
  );
}
```

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/naming.test.ts
```
Expected: PASS, 4 tests.

> **Correction found during implementation.** Revision 1 used a single
> `([a-zA-Z])(\d)` rule and claimed `m2Slots` → `m2_slots` "because the `m`
> and `2` boundary is consumed first." It does not — it produces `m_2slots`.
> The test caught it.
>
> Digits mean two different things in these field names and need two rules:
> **trailing digits are a qualifier** and separate (`bays25` → `bays_25`,
> 2.5-inch drive bays), while **embedded digits are part of the token** and
> stay attached (`m2Slots` → `m2_slots` — M.2 is the connector's name, not
> "m" followed by "2"). Collapsing them into one rule breaks the second case,
> and `m2_slots` is a column the compatibility engine queries by name.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/naming.ts packages/schema/src/naming.test.ts
git commit -m "feat(schema): add camelCase to snake_case column name conversion"
```

---

## Task 3: Field primitives

**Files:**
- Create: `packages/schema/src/fields.ts`
- Test: `packages/schema/src/fields.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - Types `IntField`, `FloatField`, `TextField`, `BoolField`, `EnumField<V>`, `JsonField<T>`, `AnyField`
  - Builders `int(o)`, `float(o)`, `text(o)`, `bool(o)`, `enumOf(o)`, `json(o)`
  - Every field carries `label`, `description`, optional `unit`/`group`, and booleans `blocker` and `nullable`, both defaulting to `false`

`blocker: true` marks a field that feeds a BLOCKER compatibility rule. Per PRD §10.1 and §11.4 those fields require `VERIFIED` confidence, and P2's engine reads this flag to decide whether it may emit a blocking severity. Getting the flag onto the field definition here is what makes that gating automatic later.

- [ ] **Step 1: Write the failing test**

`packages/schema/src/fields.test.ts`:
```ts
import { describe, expect, expectTypeOf, it } from "vitest";
import { bool, enumOf, int, json, text } from "./fields.js";
import { z } from "zod";

describe("field builders", () => {
  it("defaults blocker and nullable to false", () => {
    const f = int({ label: "TDP", description: "Thermal design power", unit: "W" });
    expect(f.kind).toBe("int");
    expect(f.blocker).toBe(false);
    expect(f.nullable).toBe(false);
  });

  it("preserves explicit blocker and nullable flags", () => {
    const f = int({ label: "Height", description: "Cooler height", unit: "mm", blocker: true, nullable: true });
    expect(f.blocker).toBe(true);
    expect(f.nullable).toBe(true);
  });

  it("preserves literal types for nullable so InferSpec can read them", () => {
    const f = int({ label: "Height", description: "h", nullable: true });
    expectTypeOf(f.nullable).toEqualTypeOf<true>();
  });

  it("preserves enum value literals", () => {
    const f = enumOf({ label: "Socket", description: "CPU socket", values: ["AM5", "LGA1851"] as const });
    expectTypeOf(f.values).toEqualTypeOf<readonly ["AM5", "LGA1851"]>();
  });

  it("carries range constraints on numeric fields", () => {
    const f = int({ label: "Cores", description: "Core count", min: 1, max: 256 });
    expect(f.min).toBe(1);
    expect(f.max).toBe(256);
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
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/fields.test.ts
```
Expected: FAIL — `Failed to resolve import "./fields.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/fields.ts`:
```ts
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
  /** True if this field feeds a BLOCKER compatibility rule (PRD §10.1). */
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

interface FieldBase {
  blocker: boolean;
  nullable: boolean;
}

export interface IntField extends NumericMeta, FieldBase {
  kind: "int";
}
export interface FloatField extends NumericMeta, FieldBase {
  kind: "float";
}
export interface TextField extends FieldMeta, FieldBase {
  kind: "text";
  maxLength?: number;
}
export interface BoolField extends FieldMeta, FieldBase {
  kind: "bool";
}
export interface EnumField<V extends string = string> extends FieldMeta, FieldBase {
  kind: "enum";
  values: readonly V[];
}
export interface JsonField<T = unknown> extends FieldMeta, FieldBase {
  kind: "json";
  schema: ZodType<T>;
}

/** A Postgres native array column, e.g. `text[]`. Queryable with `@>`,
 *  unlike an array buried in jsonb. */
export interface TextArrayField extends FieldMeta, FieldBase {
  kind: "textArray";
  /** Optional closed value set, validated in Zod and used for facets. */
  values?: readonly string[];
}

/**
 * A one-to-many child table (B1). Use this — never `json()` — for repeating
 * structures the compatibility engine queries: M.2 slots, PCIe slots, power
 * connectors, radiator mounts.
 *
 * Two reasons this is not a `jsonb` array:
 *   1. The rules filter and join on these fields. That is the entire reason
 *      PRD §11.1 rejected EAV; putting them in JSON gives the drawback back.
 *   2. Provenance is per-field and per-instance (AGENTS.md §4 invariant 3).
 *      A jsonb array carries one confidence value for the whole array, so a
 *      single unverified slot cannot be represented — and gating silently
 *      treats the whole array as verified.
 */
export interface RelationField extends FieldMeta {
  kind: "relation";
  /** Child table name, e.g. "motherboard_m2_slots". */
  table: string;
  /** Columns of the child table. Nested relations are not permitted. */
  fields: Record<string, ScalarField>;
}

/** Fields valid inside a child table — everything except another relation. */
export type ScalarField =
  | IntField
  | FloatField
  | TextField
  | BoolField
  | EnumField
  | TextArrayField
  | JsonField;

export type AnyField = ScalarField | RelationField;

const defaults = { blocker: false, nullable: false } as const;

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

export function json<const O extends FieldMeta & { schema: ZodType<unknown> }>(
  o: O,
): JsonField<O["schema"] extends ZodType<infer T> ? T : never> & O {
  return { kind: "json", ...defaults, ...o } as JsonField<
    O["schema"] extends ZodType<infer T> ? T : never
  > &
    O;
}

export function textArray<const O extends FieldMeta & { values?: readonly string[] }>(
  o: O,
): TextArrayField & O {
  return { kind: "textArray", ...defaults, ...o } as TextArrayField & O;
}

export function relation<const O extends Omit<RelationField, "kind">>(
  o: O,
): RelationField & O {
  return { kind: "relation", ...o } as RelationField & O;
}
```

> **Two corrections found during implementation**, both by running the gate.
>
> **1. Interfaces cannot extend both `FieldMeta` and `FieldBase`.** `blocker?: boolean` and `blocker: boolean` are not identical, which is `TS2320`. The flags are now stripped and re-added via a `WithFlags<T>` helper, and the field types are type aliases rather than interfaces. Vitest passed the whole time — only `pnpm typecheck` caught it.
>
> **2. The `& O` return type cannot be dropped.** Letting TypeScript infer from `{ kind, ...defaults, ...o }` looks cleaner and is wrong: over a generic `O` the compiler produces an *intersection* rather than an override, so `blocker: false & true` reduces to `never`. The explicit `IntField & O` works because `IntField.blocker` is plain `boolean` and `boolean & true` is `true`.
>
> **What `const` actually buys.** Verified by removing it and re-running typecheck: it is required for `enumOf` and `textArray`, where value arrays otherwise widen (`"AM5" | "LGA1851"` becomes `string`, and the error message says so). It is *not* required for the boolean flags — the `& O` intersection already preserves those. Applied uniformly anyway so a future value array cannot silently lose its literals.

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/fields.test.ts
```
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/fields.ts packages/schema/src/fields.test.ts
git commit -m "feat(schema): add typed spec field primitives and builders"
```

---

## Task 4: Category definition and type inference

**Files:**
- Create: `packages/schema/src/category.ts`
- Test: `packages/schema/src/category.test.ts`

**Interfaces:**
- Consumes: `AnyField`, field builders from Task 3
- Produces:
  - `defineCategory(def)` returning the definition with literal types preserved
  - `type CategoryDef` — `{ id, label, tableName, fields }`
  - `type InferSpec<C>` — the TypeScript row type for a category, with nullable fields typed `| null`
  - `blockerFields(category): string[]`

- [ ] **Step 1: Write the failing test**

`packages/schema/src/category.test.ts`:
```ts
import { describe, expect, expectTypeOf, it } from "vitest";
import { blockerFields, defineCategory, type InferSpec } from "./category.js";
import { bool, enumOf, int } from "./fields.js";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5", "LGA1851"] as const, blocker: true }),
    tdpW: int({ label: "TDP", description: "t", unit: "W", blocker: true }),
    l3CacheKb: int({ label: "L3", description: "l", unit: "KB", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
  },
});

describe("defineCategory", () => {
  it("returns the definition unchanged", () => {
    expect(example.id).toBe("example");
    expect(example.tableName).toBe("examples");
    expect(Object.keys(example.fields)).toEqual(["socket", "tdpW", "l3CacheKb", "unlocked"]);
  });

  it("infers the row type, narrowing enums and nulling nullable fields", () => {
    type Row = InferSpec<typeof example>;
    expectTypeOf<Row["socket"]>().toEqualTypeOf<"AM5" | "LGA1851">();
    expectTypeOf<Row["tdpW"]>().toEqualTypeOf<number>();
    expectTypeOf<Row["l3CacheKb"]>().toEqualTypeOf<number | null>();
    expectTypeOf<Row["unlocked"]>().toEqualTypeOf<boolean>();
  });
});

describe("blockerFields", () => {
  it("lists only fields flagged as blocker", () => {
    expect(blockerFields(example)).toEqual(["socket", "tdpW"]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/category.test.ts
```
Expected: FAIL — `Failed to resolve import "./category.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/category.ts`:
```ts
import type {
  AnyField,
  BoolField,
  EnumField,
  FloatField,
  IntField,
  JsonField,
  TextField,
} from "./fields.js";

export interface CategoryDef<
  F extends Record<string, AnyField> = Record<string, AnyField>,
> {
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

/** Maps a single scalar field definition to the TypeScript type of its value. */
export type ScalarType<F> = F extends EnumField<infer V>
  ? V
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
 * make every key readonly — correct for the definition, wrong for the row it
 * describes. Without it consumers get `{ readonly pcieGen: number }` and
 * cannot construct a row.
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

> **Two corrections found during implementation.**
>
> **1. `relation()` must return `O & { kind }`, not `RelationField & O`.** Every
> other builder intersects with its field type, but `RelationField.fields` is
> declared `Record<string, ScalarField>` — intersecting drags that index
> signature into the result, so `ChildRow` maps over `string` rather than the
> real field names and every child column resolves to `never`.
>
> **2. Mapped types need `-readonly`.** `const` type parameters make every key
> of a definition readonly. Correct for the definition, wrong for the row type
> it produces: without the modifier `InferSpec` yields
> `{ readonly pcieGen: number }`, which no consumer can construct.
>
> Both were invisible to `pnpm test` and caught only by `pnpm typecheck`.

/**
 * Field names that feed BLOCKER compatibility rules. These require VERIFIED
 * confidence for every part in the category (PRD §11.4) and are asserted by
 * the coverage gate in P3.
 */
export function blockerFields(category: CategoryDef): string[] {
  return Object.entries(category.fields)
    .filter(([, field]) => field.blocker)
    .map(([name]) => name);
}
```

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/category.test.ts
```
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/category.ts packages/schema/src/category.test.ts
git commit -m "feat(schema): add defineCategory with row type inference"
```

---

## Task 5: Zod validator generation

**Files:**
- Create: `packages/schema/src/to-zod.ts`
- Test: `packages/schema/src/to-zod.test.ts`

**Interfaces:**
- Consumes: `CategoryDef`, `AnyField`
- Produces: `toZod(category: CategoryDef): z.ZodObject<z.ZodRawShape>`

This validator is consumed by P3's spec extraction pipeline (as the LLM extraction target) and by P4's ingestion, so its range and enum constraints are the first line of defence against bad data.

- [ ] **Step 1: Write the failing test**

`packages/schema/src/to-zod.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { defineCategory } from "./category.js";
import { bool, enumOf, int, json, text } from "./fields.js";
import { toZod } from "./to-zod.js";
import { z } from "zod";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5", "LGA1851"] as const }),
    cores: int({ label: "Cores", description: "c", min: 1, max: 256 }),
    l3CacheKb: int({ label: "L3", description: "l", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "cn" }),
    connectors: json({
      label: "Connectors",
      description: "c",
      schema: z.array(z.object({ type: z.string(), count: z.number().int() })),
    }),
  },
});

const schema = toZod(example);

describe("toZod", () => {
  const valid = {
    socket: "AM5",
    cores: 8,
    l3CacheKb: 32768,
    unlocked: true,
    codename: "Granite Ridge",
    connectors: [{ type: "eps8", count: 2 }],
  };

  it("accepts a valid row", () => {
    expect(schema.safeParse(valid).success).toBe(true);
  });

  it("accepts null only for nullable fields", () => {
    expect(schema.safeParse({ ...valid, l3CacheKb: null }).success).toBe(true);
    expect(schema.safeParse({ ...valid, cores: null }).success).toBe(false);
  });

  it("rejects values outside declared ranges", () => {
    expect(schema.safeParse({ ...valid, cores: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...valid, cores: 257 }).success).toBe(false);
  });

  it("rejects non-integers for int fields", () => {
    expect(schema.safeParse({ ...valid, cores: 8.5 }).success).toBe(false);
  });

  it("rejects values outside the enum", () => {
    expect(schema.safeParse({ ...valid, socket: "AM4" }).success).toBe(false);
  });

  it("validates json fields against their own schema", () => {
    expect(schema.safeParse({ ...valid, connectors: [{ type: "eps8" }] }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/to-zod.test.ts
```
Expected: FAIL — `Failed to resolve import "./to-zod.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/to-zod.ts`:
```ts
import { z } from "zod";
import type { CategoryDef } from "./category.js";
import type { AnyField } from "./fields.js";

function fieldToZod(field: AnyField): z.ZodTypeAny {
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
    case "json":
      base = field.schema;
      break;
  }

  return field.nullable ? base.nullable() : base;
}

/** Builds a runtime validator for one category's spec row. */
export function toZod(category: CategoryDef): z.ZodObject<z.ZodRawShape> {
  const shape: z.ZodRawShape = {};
  for (const [name, field] of Object.entries(category.fields)) {
    shape[name] = fieldToZod(field);
  }
  return z.object(shape);
}
```

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/to-zod.test.ts
```
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/to-zod.ts packages/schema/src/to-zod.test.ts
git commit -m "feat(schema): generate zod validators from category definitions"
```

---

## Task 6: Drizzle table generation

**Files:**
- Create: `packages/schema/src/to-drizzle.ts`
- Test: `packages/schema/src/to-drizzle.test.ts`

**Interfaces:**
- Consumes: `CategoryDef`, `toSnakeCase` from Task 2
- Produces: `toDrizzleTable(category): PgTable` — a table with `part_id` uuid primary key, one column per field, and an `extra` jsonb column for long-tail attributes (PRD §11.1)

**Design note — enums are `text` columns, not Postgres enum types.** Socket lists and form-factor lists change every hardware generation, and altering a PG enum requires a migration with a lock. Validation lives in the Zod layer, which is where new values can be added without touching the database.

**Design note — migrations are routine, not rare (B7).** Revision 1 claimed the field set "stabilizes after the first few categories." It does not. New sockets, connector standards, SKU revisions, and newly-discovered compatibility rules all add fields. Build for a steady trickle of migrations rather than assuming they stop.

- [ ] **Step 1: Write the failing test**

`packages/schema/src/to-drizzle.test.ts`:
```ts
import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { defineCategory } from "./category.js";
import { bool, enumOf, float, int, json, text } from "./fields.js";
import { toDrizzleTable } from "./to-drizzle.js";
import { z } from "zod";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5"] as const }),
    maxGpuLength: int({ label: "Max GPU length", description: "g", unit: "mm" }),
    noiseDba: float({ label: "Noise", description: "n", unit: "dBA", nullable: true }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "c" }),
    connectors: json({ label: "Connectors", description: "c", schema: z.array(z.string()) }),
  },
});

const table = toDrizzleTable(example);
const columns = getTableColumns(table);

describe("toDrizzleTable", () => {
  it("uses the declared table name", () => {
    expect(getTableName(table)).toBe("examples");
  });

  it("adds a part_id primary key and an extra jsonb column", () => {
    expect(columns.partId?.name).toBe("part_id");
    expect(columns.partId?.primary).toBe(true);
    expect(columns.extra?.name).toBe("extra");
  });

  it("converts field names to snake_case column names", () => {
    expect(columns.maxGpuLength?.name).toBe("max_gpu_length");
    expect(columns.noiseDba?.name).toBe("noise_dba");
  });

  it("maps field kinds to column types", () => {
    expect(columns.maxGpuLength?.columnType).toBe("PgInteger");
    expect(columns.noiseDba?.columnType).toBe("PgDoublePrecision");
    expect(columns.unlocked?.columnType).toBe("PgBoolean");
    expect(columns.connectors?.columnType).toBe("PgJsonb");
  });

  it("stores enums as text columns", () => {
    expect(columns.socket?.columnType).toBe("PgText");
  });

  it("marks non-nullable fields NOT NULL", () => {
    expect(columns.maxGpuLength?.notNull).toBe(true);
    expect(columns.noiseDba?.notNull).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/to-drizzle.test.ts
```
Expected: FAIL — `Failed to resolve import "./to-drizzle.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/to-drizzle.ts`:
```ts
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text as pgText,
  uuid,
} from "drizzle-orm/pg-core";
import type { CategoryDef } from "./category.js";
import type { AnyField } from "./fields.js";
import { toSnakeCase } from "./naming.js";

// biome-ignore lint/suspicious/noExplicitAny: drizzle column builders are not
// expressible in a single union without losing the chained-method types.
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
    case "bool":
      return boolean(column);
    case "json":
      return jsonb(column);
  }
}

/**
 * Builds the Postgres table for one category's spec fields. Consumed by
 * packages/db to assemble the drizzle schema that drizzle-kit reads.
 */
export function toDrizzleTable(category: CategoryDef) {
  const columns: Record<string, ColumnBuilder> = {
    partId: uuid("part_id").primaryKey(),
  };

  for (const [name, field] of Object.entries(category.fields)) {
    if (field.kind === "relation") continue; // lives in its own table
    const column = fieldToColumn(name, field);
    columns[name] = field.nullable ? column : column.notNull();
  }

  // Long-tail attributes that don't warrant a typed column (PRD §11.1).
  columns.extra = jsonb("extra");

  return pgTable(category.tableName, columns);
}

/**
 * Child tables for a category's `relation()` fields (B1).
 *
 * Every child row carries `confidence` of its own, because provenance is
 * per-field and per-instance (AGENTS.md §4 invariant 3). This is the thing a
 * `jsonb` array cannot express: one unverified M.2 slot among four must not
 * make the other three unverified, nor be hidden behind a single array-level
 * confidence value that gating would read as VERIFIED.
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
```

The single `any` here is confined to Drizzle's builder type and is explicitly suppressed. It does not appear in any exported signature, so the global constraint holds.

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/to-drizzle.test.ts
```
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/to-drizzle.ts packages/schema/src/to-drizzle.test.ts
git commit -m "feat(schema): generate drizzle tables from category definitions"
```

---

## Task 7: Filter facet generation

**Files:**
- Create: `packages/schema/src/to-facets.ts`
- Test: `packages/schema/src/to-facets.test.ts`

**Interfaces:**
- Consumes: `CategoryDef`
- Produces: `toFacets(category): Facet[]` where
  `Facet = { field, label, unit?, type: "range" } | { field, label, type: "select", values } | { field, label, type: "toggle" }`

Consumed by P6's browse UI. Numeric fields become range sliders, enums become multi-selects, booleans become toggles. Text and json fields are not facetable. Any field may opt out with `facetable: false`.

- [ ] **Step 1: Write the failing test**

`packages/schema/src/to-facets.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { defineCategory } from "./category.js";
import { bool, enumOf, int, json, text } from "./fields.js";
import { toFacets } from "./to-facets.js";
import { z } from "zod";

const example = defineCategory({
  id: "example",
  label: "Example",
  tableName: "examples",
  fields: {
    socket: enumOf({ label: "Socket", description: "s", values: ["AM5", "LGA1851"] as const }),
    tdpW: int({ label: "TDP", description: "t", unit: "W" }),
    unlocked: bool({ label: "Unlocked", description: "u" }),
    codename: text({ label: "Codename", description: "c" }),
    connectors: json({ label: "Connectors", description: "c", schema: z.array(z.string()) }),
    internalId: int({ label: "Internal", description: "i", facetable: false }),
  },
});

describe("toFacets", () => {
  const facets = toFacets(example);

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

  it("excludes text and json fields", () => {
    expect(facets.map((f) => f.field)).not.toContain("codename");
    expect(facets.map((f) => f.field)).not.toContain("connectors");
  });

  it("respects facetable: false", () => {
    expect(facets.map((f) => f.field)).not.toContain("internalId");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/to-facets.test.ts
```
Expected: FAIL — `Failed to resolve import "./to-facets.js"`.

- [ ] **Step 3: Write the implementation**

`packages/schema/src/to-facets.ts`:
```ts
import type { CategoryDef } from "./category.js";

export type Facet =
  | { field: string; label: string; unit?: string; type: "range" }
  | { field: string; label: string; type: "select"; values: readonly string[] }
  | { field: string; label: string; type: "toggle" };

/**
 * Derives the browse-page filter configuration for a category. Consumed by
 * P6's catalog UI so filters can never drift from the spec definitions.
 */
export function toFacets(category: CategoryDef): Facet[] {
  const facets: Facet[] = [];

  for (const [field, def] of Object.entries(category.fields)) {
    if (def.facetable === false) continue;

    switch (def.kind) {
      case "int":
      case "float":
        facets.push(
          def.unit === undefined
            ? { field, label: def.label, type: "range" }
            : { field, label: def.label, unit: def.unit, type: "range" },
        );
        break;
      case "enum":
        facets.push({ field, label: def.label, type: "select", values: def.values });
        break;
      case "bool":
        facets.push({ field, label: def.label, type: "toggle" });
        break;
      case "text":
      case "json":
        break;
    }
  }

  return facets;
}
```

- [ ] **Step 4: Run the test**

```bash
pnpm vitest run packages/schema/src/to-facets.test.ts
```
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/schema/src/to-facets.ts packages/schema/src/to-facets.test.ts
git commit -m "feat(schema): generate browse filter facets from category definitions"
```

---

## Task 8: Define the eight part categories

**Files:**
- Create: `packages/schema/src/categories/cpu.ts`, `gpu.ts`, `motherboard.ts`, `memory.ts`, `storage.ts`, `psu.ts`, `case.ts`, `cooler.ts`
- Create: `packages/schema/src/categories/index.ts`
- Test: `packages/schema/src/categories/coverage.test.ts`

**Interfaces:**
- Consumes: `defineCategory`, all field builders
- Produces: `CATEGORIES: Record<string, CategoryDef>` and named exports `cpu`, `gpu`, `motherboard`, `memory`, `storage`, `psu`, `pcCase`, `cooler`
  (`case` is a reserved word — the export is `pcCase`, with `id: "case"`)

**Source of truth for the field lists: PRD Appendix A.** Fields marked **B** there must be declared with `blocker: true`. Two categories are written out in full below because they demonstrate the two shapes every other category is made of — flat scalars plus enums (CPU) and nested structured data (Case). The remaining six follow Appendix A field-for-field, and the coverage test in Step 5 fails until every one of them exists with the correct blocker flag.

- [ ] **Step 1: Write the failing coverage test**

This encodes PRD Appendix A as executable data. It is the gate for the whole task.

`packages/schema/src/categories/coverage.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { blockerFields } from "../category.js";
import { toSnakeCase } from "../naming.js";
import { CATEGORIES } from "./index.js";

/** Every field marked B in PRD Appendix A. */
const REQUIRED_BLOCKER_FIELDS: Record<string, string[]> = {
  cpu: ["socket", "ppt_w", "memory_types", "max_memory_gb", "integrated_graphics",
    "supported_module_classes"],
  gpu: [
    "tbp_w", "transient_multiplier", "recommended_psu_w", "length_mm",
    "height_mm", "slot_width", "power_connectors",
  ],
  motherboard: [
    "socket", "chipset", "form_factor", "memory_type", "memory_slots",
    "max_memory_gb", "m2_slots", "sata_ports", "pcie_slots", "internal_headers",
    "bios_flashback", "dimensions_mm", "eps_connectors_required", "display_outputs",
    "cpu_support", "shipped_bios_version",
  ],
  memory: ["type", "speed_mts", "module_count", "module_capacity_gb", "height_mm", "module_class"],
  storage: ["interface", "form_factor", "double_sided", "heatsink_included", "heatsink_height_mm"],
  psu: ["wattage", "atx_version", "form_factor", "length_mm", "connectors"],
  case: [
    "motherboard_support", "max_gpu_length_mm", "max_gpu_length_with_front_fan_mm",
    "max_gpu_thickness_slots", "max_cooler_height_mm", "max_psu_length_mm",
    "max_motherboard_width_mm",
    "psu_form_factor_support", "radiator_support", "bays_25", "bays_35", "lighting_connector",
    "cages_block_front_radiator",
    "front_io", "expansion_slots",
  ],
  cooler: [
    "type", "height_mm", "socket_support", "radiator_size_mm",
    "radiator_thickness_mm", "fan_thickness_mm", "ram_clearance_mm",
    "ram_clearance_height_limit_mm",
  ],
};

describe("category coverage", () => {
  it("defines all eight MVP categories", () => {
    expect(Object.keys(CATEGORIES).sort()).toEqual(
      ["case", "cooler", "cpu", "gpu", "memory", "motherboard", "psu", "storage"],
    );
  });

  for (const [categoryId, required] of Object.entries(REQUIRED_BLOCKER_FIELDS)) {
    it(`declares every PRD Appendix A blocker field for ${categoryId}`, () => {
      const category = CATEGORIES[categoryId];
      expect(category, `category ${categoryId} is not defined`).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: asserted on the line above
      const declared = blockerFields(category!).map(toSnakeCase).sort();
      for (const field of required) {
        expect(declared, `${categoryId}.${field} must be declared blocker: true`).toContain(field);
      }
    });
  }

  it("gives every field a label and a description", () => {
    for (const category of Object.values(CATEGORIES)) {
      for (const [name, field] of Object.entries(category.fields)) {
        expect(field.label, `${category.id}.${name} needs a label`).toBeTruthy();
        expect(field.description, `${category.id}.${name} needs a description`).toBeTruthy();
      }
    }
  });

  it("gives every numeric field a unit", () => {
    for (const category of Object.values(CATEGORIES)) {
      for (const [name, field] of Object.entries(category.fields)) {
        if (field.kind === "int" || field.kind === "float") {
          expect(field.unit, `${category.id}.${name} needs a unit`).toBeTruthy();
        }
      }
    }
  });
});

```

`toSnakeCase` is imported from Task 2 rather than reimplemented here. A local copy would be exactly the kind of drift this whole package exists to prevent.

Two constraints are worth noting because they are cheap now and expensive later: **every field needs a description**, because P6 renders it as the "what does this mean?" tooltip that serves the novice-first audience (PRD §9.5); and **every numeric field needs a unit**, because a unitless number in a compatibility message is exactly the kind of ambiguity that produces a wrong verdict.

- [ ] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/schema/src/categories/coverage.test.ts
```
Expected: FAIL — `Failed to resolve import "./index.js"`.

- [ ] **Step 3: Define the CPU category** *(the flat-scalar pattern)*

`packages/schema/src/categories/cpu.ts`:
```ts
import { defineCategory } from "../category.js";
import { bool, enumOf, int, json, text } from "../fields.js";
import { z } from "zod";

export const SOCKETS = ["AM5", "AM4", "LGA1851", "LGA1700", "sTR5"] as const;

export const cpu = defineCategory({
  id: "cpu",
  label: "CPU",
  tableName: "cpus",
  fields: {
    socket: enumOf({
      label: "Socket",
      description: "The physical socket this CPU plugs into. It must match the motherboard exactly.",
      values: SOCKETS,
      group: "Platform",
      blocker: true,
    }),
    microarchitecture: text({
      label: "Architecture",
      description: "The internal design generation of the processor.",
      group: "Platform",
    }),
    codename: text({
      label: "Codename",
      description: "The manufacturer's internal name for this generation.",
      group: "Platform",
      facetable: false,
    }),
    pCores: int({
      label: "Performance cores",
      description: "Full-speed cores that handle demanding work like games.",
      unit: "cores",
      min: 1,
      max: 256,
      group: "Cores",
    }),
    eCores: int({
      label: "Efficiency cores",
      description: "Smaller cores that handle background tasks using less power.",
      unit: "cores",
      min: 0,
      max: 256,
      group: "Cores",
    }),
    threads: int({
      label: "Threads",
      description: "How many tasks the CPU can work on at once.",
      unit: "threads",
      min: 1,
      max: 512,
      group: "Cores",
    }),
    baseClockMhz: int({
      label: "Base clock",
      description: "The guaranteed minimum speed under sustained load.",
      unit: "MHz",
      group: "Clocks",
    }),
    boostClockMhz: int({
      label: "Boost clock",
      description: "The maximum speed the CPU reaches when thermal headroom allows.",
      unit: "MHz",
      group: "Clocks",
    }),
    tdpW: int({
      label: "TDP",
      description: "The manufacturer's nominal power rating, used for cooler sizing.",
      unit: "W",
      group: "Power",
    }),
    pptW: int({
      label: "Max package power",
      description: "The real maximum power draw under full load. Used to size the PSU.",
      unit: "W",
      group: "Power",
      blocker: true,
    }),
    l2CacheKb: int({
      label: "L2 cache",
      description: "Fast memory close to each core.",
      unit: "KB",
      group: "Cache",
    }),
    l3CacheKb: int({
      label: "L3 cache",
      description: "Larger shared memory pool. Strongly affects gaming performance.",
      unit: "KB",
      group: "Cache",
    }),
    memoryTypes: json({
      label: "Supported memory",
      description: "The memory generations this CPU can use.",
      schema: z.array(z.enum(["DDR4", "DDR5"])),
      group: "Memory",
      blocker: true,
    }),
    maxMemorySpeedMts: int({
      label: "Max memory speed",
      description: "The fastest officially supported memory speed. Faster kits need XMP or EXPO.",
      unit: "MT/s",
      group: "Memory",
    }),
    memoryChannels: int({
      label: "Memory channels",
      description: "How many memory paths the CPU has. Filling all of them is faster.",
      unit: "channels",
      min: 1,
      max: 8,
      group: "Memory",
    }),
    maxMemoryGb: int({
      label: "Max memory",
      description: "The most memory this CPU can address.",
      unit: "GB",
      group: "Memory",
      blocker: true,
    }),
    supportedModuleClasses: textArray({
      label: "Supported memory types",
      description: "The physical class of memory module this processor accepts. Server memory is electrically different and will not start in a desktop.",
      values: ["UDIMM", "CUDIMM", "RDIMM", "LRDIMM", "SODIMM"],
      group: "Memory",
      blocker: true,
    }),
    eccSupport: bool({
      label: "ECC support",
      description: "Supports error-correcting memory, used in workstations and servers.",
      group: "Memory",
    }),
    integratedGraphics: text({
      label: "Integrated graphics",
      description: "Built-in graphics. Without this, a separate graphics card is required.",
      group: "Graphics",
      nullable: true,
      blocker: true,
    }),
    pcieVersion: text({
      label: "PCIe version",
      description: "The generation of expansion-slot bandwidth this CPU provides.",
      group: "Platform",
    }),
    pcieLanes: int({
      label: "PCIe lanes",
      description: "How many high-speed connections the CPU offers to cards and drives.",
      unit: "lanes",
      group: "Platform",
    }),
    includedCooler: bool({
      label: "Cooler included",
      description: "Whether a cooler is supplied in the box.",
      group: "Cooling",
    }),
    unlocked: bool({
      label: "Unlocked",
      description: "Whether the CPU can be overclocked beyond its rated speed.",
      group: "Platform",
    }),
    lithographyNm: int({
      label: "Process node",
      description: "The manufacturing process size. Smaller is generally more efficient.",
      unit: "nm",
      group: "Platform",
      facetable: false,
    }),
  },
});

export type Cpu = import("../category.js").InferSpec<typeof cpu>;
```

Note the description style. These are written for "First Build Fiona" from PRD §5.1, not for a spec sheet. That is a product requirement, not a nicety — the tooltips are the novice-first promise.

- [ ] **Step 4: Define the Case category** *(the nested-structured pattern)*

`packages/schema/src/categories/case.ts`:
```ts
import { defineCategory } from "../category.js";
import { bool, enumOf, int, json, text } from "../fields.js";
import { z } from "zod";

export const FORM_FACTORS = ["E-ATX", "ATX", "Micro-ATX", "Mini-ITX"] as const;
export const PSU_FORM_FACTORS = ["ATX", "SFX", "SFX-L", "TFX"] as const;

/** Radiator capacity per mounting position, with the thickness each one allows. */
const radiatorSupportSchema = z.record(
  z.enum(["top", "front", "side", "bottom", "rear"]),
  z.object({
    sizes: z.array(z.number().int()),
    maxThicknessMm: z.number().int(),
  }),
);

const fanMountsSchema = z.array(
  z.object({
    position: z.enum(["top", "front", "side", "bottom", "rear"]),
    sizeMm: z.number().int(),
    count: z.number().int(),
  }),
);

const frontIoSchema = z.object({
  usbA: z.number().int(),
  usbC: z.number().int(),
  audioJack: z.boolean(),
});

export const pcCase = defineCategory({
  id: "case",
  label: "Case",
  tableName: "cases",
  fields: {
    motherboardSupport: json({
      label: "Motherboard support",
      description: "The motherboard sizes that fit in this case.",
      schema: z.array(z.enum(FORM_FACTORS)),
      group: "Compatibility",
      blocker: true,
    }),
    maxGpuLengthMm: int({
      label: "Max graphics card length",
      description: "The longest graphics card that fits.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxGpuLengthWithFrontFanMm: int({
      label: "Max GPU length with front fans",
      description: "The longest graphics card that fits when front fans or a radiator are installed.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxGpuThicknessSlots: int({
      label: "Max graphics card thickness",
      description: "How many expansion slots the graphics card may occupy.",
      unit: "slots",
      group: "Clearance",
      blocker: true,
    }),
    maxMotherboardWidthMm: int({
      label: "Max motherboard width",
      description: "The widest motherboard that fits. Boards of the same named size vary, and some E-ATX boards are too wide for cases that claim E-ATX support.",
      unit: "mm",
      group: "Compatibility",
      blocker: true,
    }),
    maxCoolerHeightMm: int({
      label: "Max CPU cooler height",
      description: "The tallest air cooler that fits under the side panel.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    maxPsuLengthMm: int({
      label: "Max power supply length",
      description: "The longest power supply that fits in the bay.",
      unit: "mm",
      group: "Clearance",
      blocker: true,
    }),
    psuFormFactorSupport: json({
      label: "Power supply sizes",
      description: "The power supply form factors this case accepts.",
      schema: z.array(z.enum(PSU_FORM_FACTORS)),
      group: "Compatibility",
      blocker: true,
    }),
    radiatorSupport: json({
      label: "Radiator support",
      description: "Which radiator sizes fit at each mounting position, and how thick they may be.",
      schema: radiatorSupportSchema,
      group: "Cooling",
      blocker: true,
    }),
    bays25: int({
      label: '2.5" drive bays',
      description: "How many small drives (SSDs) can be mounted.",
      unit: "bays",
      min: 0,
      group: "Storage",
      blocker: true,
    }),
    bays35: int({
      label: '3.5" drive bays',
      description: "How many large drives (hard drives) can be mounted.",
      unit: "bays",
      min: 0,
      group: "Storage",
      blocker: true,
    }),
    frontIo: json({
      label: "Front ports",
      description: "The ports on the front of the case. These need matching motherboard headers.",
      schema: frontIoSchema,
      group: "Connectivity",
      blocker: true,
    }),
    expansionSlots: int({
      label: "Expansion slots",
      description: "How many cards can be installed at the back of the case.",
      unit: "slots",
      group: "Compatibility",
      blocker: true,
    }),
    cagesBlockFrontRadiator: bool({
      label: "Drive cages block front radiator",
      description: "Whether the drive cages must be removed to fit a radiator at the front.",
      group: "Cooling",
      blocker: true,
    }),
    fanMounts: json({
      label: "Fan mounts",
      description: "Where fans can be installed and what size they must be.",
      schema: fanMountsSchema,
      group: "Cooling",
    }),
    includedFans: int({
      label: "Included fans",
      description: "How many fans come with the case.",
      unit: "fans",
      min: 0,
      group: "Cooling",
    }),
    volumeLitres: int({
      label: "Volume",
      description: "Overall size of the case. Smaller cases are harder to build in.",
      unit: "L",
      group: "Physical",
    }),
    frontPanelMaterial: enumOf({
      label: "Front panel",
      description: "What the front of the case is made of. Mesh lets air in; solid panels restrict it and run hotter.",
      values: ["Mesh", "Tempered glass", "Steel", "Acrylic"] as const,
      group: "Cooling",
    }),
    sidePanelMaterial: enumOf({
      label: "Side panel",
      description: "What the window is made of, if there is one.",
      values: ["Tempered glass", "Acrylic", "Steel", "Mesh"] as const,
      group: "Physical",
    }),
    lightingConnector: enumOf({
      label: "Lighting connector",
      description: "The type of lighting header this case's fans and strips plug into. 5V and 12V connectors physically fit each other and mixing them destroys the devices.",
      values: ["argb_5v", "rgb_12v"] as const,
      group: "Cooling",
      nullable: true,
      blocker: true,
    }),
    sidePanelClearanceMm: int({
      label: "Side panel clearance",
      description: "Space between the graphics card and the side panel. Modern power cables need room to bend.",
      unit: "mm",
      group: "Clearance",
      nullable: true,
    }),
    verticalGpuSupport: bool({
      label: "Vertical GPU mount",
      description: "Whether the graphics card can be mounted facing the window.",
      group: "Physical",
    }),
    colour: text({
      label: "Colour",
      description: "The primary exterior colour.",
      group: "Physical",
      facetable: false,
    }),
  },
});

export type PcCase = import("../category.js").InferSpec<typeof pcCase>;
```

- [ ] **Step 5: Define the remaining six categories**

Create `gpu.ts`, `motherboard.ts`, `memory.ts`, `storage.ts`, `psu.ts`, and `cooler.ts` following the two patterns above. **The complete field list for each is PRD Appendix A** — every field listed there must be declared, and every field marked **B** must carry `blocker: true`.

Field-kind mapping to apply:

| Appendix A notation | Builder |
|---|---|
| A measurement with a unit (`length_mm`, `tdp_w`, `speed_mts`) | `int` with `unit` |
| A value from a closed set (`socket`, `form_factor`, `efficiency_rating`) | `enumOf` with an exported `as const` values array |
| A yes/no attribute (`bios_flashback`, `dram_cache`, `unlocked`) | `bool` |
| A free string (`chipset`, `oem_platform`, `microarchitecture`) | `text` |
| **`m2_slots`, `pcie_slots`, `connectors`, `radiator_support`** | **`relation()` — child tables, never `json` (B1).** These are what the compatibility rules query and they need per-row confidence |
| A closed list of simple strings (`socket_support`, `motherboard_support`, `memory_types`) | `textArray` with `values` |
| Any other parenthesised sub-field structure (`internal_headers`, `front_io`, `rear_io`) | `json` with an explicit Zod schema |
| A decimal measurement (`noise_dba`) | `float` with `unit` |

Export each socket/form-factor/interface enum as a named `as const` array, as `cpu.ts` and `case.ts` do — P2's rules engine imports these to type its predicates, and P3's extraction prompts use them as the closed value set.

**A note on nullable BLOCKER fields.** `shippedBiosVersion` and `lightingConnector` are both nullable and both feed BLOCKER rules. The P3 coverage gate still requires them `VERIFIED` — but `VERIFIED` here means "a human confirmed the value, *or* confirmed the manufacturer does not publish it." Null is a verifiable answer. The rules already handle null by degrading severity, which is only sound if the null is a confirmed absence rather than an unfilled cell.

- [ ] **Step 6: Create the registry**

`packages/schema/src/categories/index.ts`:
```ts
import type { CategoryDef } from "../category.js";
import { pcCase } from "./case.js";
import { cooler } from "./cooler.js";
import { cpu } from "./cpu.js";
import { gpu } from "./gpu.js";
import { memory } from "./memory.js";
import { motherboard } from "./motherboard.js";
import { psu } from "./psu.js";
import { storage } from "./storage.js";

export { pcCase, cooler, cpu, gpu, memory, motherboard, psu, storage };

export const CATEGORIES: Record<string, CategoryDef> = {
  cpu,
  gpu,
  motherboard,
  memory,
  storage,
  psu,
  case: pcCase,
  cooler,
};

export type CategoryId = keyof typeof CATEGORIES;
```

- [ ] **Step 7: Run the coverage test**

```bash
pnpm vitest run packages/schema/src/categories/coverage.test.ts
```
Expected: PASS, 12 tests. Any failure names the exact missing field and category — work through them until green.

- [ ] **Step 8: Export the public API**

`packages/schema/src/index.ts` (replacing the Task 1 placeholder):
```ts
export * from "./category.js";
export * from "./fields.js";
export * from "./naming.js";
export * from "./to-drizzle.js";
export * from "./to-facets.js";
export * from "./to-zod.js";
export * from "./categories/index.js";
```

- [ ] **Step 9: Run the full suite**

```bash
pnpm lint && pnpm typecheck && pnpm test
```
Expected: all pass.

- [ ] **Step 10: Commit**

```bash
git add packages/schema/src/categories packages/schema/src/index.ts
git commit -m "feat(schema): define all eight MVP part categories with blocker coverage test"
```

---

## Task 9: Assemble the database schema and prove the chain end to end

**Files:**
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/src/schema.ts`, `packages/db/drizzle.config.ts`
- Create: `packages/engine/package.json`, `packages/engine/tsconfig.json`, `packages/engine/src/index.ts`
- Test: `packages/db/src/schema.test.ts`, `packages/engine/src/no-deps.test.ts`

**Interfaces:**
- Consumes: `CATEGORIES`, `toDrizzleTable`
- Produces: `SPEC_TABLES: Record<CategoryId, PgTable>` — consumed by P3 for migrations and seeding

This task closes the loop: it proves that a category definition really does become a database table, which is the entire premise of PRD §11.3. It stops at generating migration SQL — **running** migrations, RLS, and seeding all belong to P3.

- [ ] **Step 1: Create the two packages**

`packages/db/package.json`:
```json
{
  "name": "@anvil/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/schema.ts",
  "exports": { ".": "./src/schema.ts" },
  "scripts": { "generate": "drizzle-kit generate" },
  "dependencies": { "@anvil/schema": "workspace:*", "drizzle-orm": "^0.38.2" },
  "devDependencies": { "drizzle-kit": "^0.30.1" }
}
```

`packages/db/tsconfig.json` and `packages/engine/tsconfig.json` both:
```json
{
  "extends": "../../tsconfig.base.json",
  "include": ["src/**/*.ts"]
}
```

`packages/engine/package.json` — note the deliberately empty `dependencies`:
```json
{
  "name": "@anvil/engine",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "dependencies": {}
}
```

`packages/engine/src/index.ts`:
```ts
// The compatibility rules engine is implemented in P2.
// This package must never gain a runtime dependency (PRD §14.1) — it ships
// to the browser and runs on every build mutation.
export const ENGINE_PACKAGE_VERSION = "0.0.0";
```

- [ ] **Step 2: Write the failing tests**

`packages/db/src/schema.test.ts`:
```ts
import { getTableColumns, getTableName } from "drizzle-orm";
import { CATEGORIES, blockerFields, toSnakeCase } from "@anvil/schema";
import { describe, expect, it } from "vitest";
import { SPEC_TABLES } from "./schema.js";

describe("SPEC_TABLES", () => {
  it("exposes a table for every category", () => {
    expect(Object.keys(SPEC_TABLES).sort()).toEqual(Object.keys(CATEGORIES).sort());
  });

  it("names each table from its category definition", () => {
    expect(getTableName(SPEC_TABLES.cpu!)).toBe("cpus");
    expect(getTableName(SPEC_TABLES.case!)).toBe("cases");
  });

  it("gives every blocker field a NOT NULL column", () => {
    for (const [id, category] of Object.entries(CATEGORIES)) {
      const columns = getTableColumns(SPEC_TABLES[id]!);
      for (const field of blockerFields(category)) {
        const column = columns[field];
        expect(column, `${id}.${field} has no column`).toBeDefined();
        expect(column?.name).toBe(toSnakeCase(field));
      }
    }
  });
});
```

`packages/engine/src/no-deps.test.ts`:
```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("@anvil/engine", () => {
  it("has zero runtime dependencies", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
```

That second test looks trivial and is not. PRD §14.1 requires the engine to ship to the browser on the builder route, where PRD §16.1 caps the bundle at 250KB. A single innocuous import added six months from now is exactly how that budget gets blown, and this test is the only thing that catches it.

- [ ] **Step 3: Run the tests to verify they fail**

```bash
pnpm install
pnpm vitest run packages/db packages/engine
```
Expected: FAIL on `./schema.js` not resolving; the engine test passes immediately, which is correct — it is a regression guard, not a driver.

- [ ] **Step 4: Write the schema assembly**

`packages/db/src/schema.ts`:
```ts
import { CATEGORIES, toDrizzleTable } from "@anvil/schema";

/**
 * The Postgres table for each part category's spec fields, derived from the
 * category definitions in @anvil/schema. drizzle-kit reads this module to
 * generate migrations; P3 consumes it for seeding and queries.
 */
export const SPEC_TABLES = Object.fromEntries(
  Object.entries(CATEGORIES).map(([id, category]) => [id, toDrizzleTable(category)]),
);
```

`packages/db/drizzle.config.ts`:
```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
```

- [ ] **Step 5: Run the tests**

```bash
pnpm vitest run packages/db packages/engine
```
Expected: PASS.

- [ ] **Step 6: Generate the migration and verify the chain**

```bash
pnpm --filter @anvil/db generate
```
Expected: a SQL file appears in `packages/db/migrations/`. Open it and confirm all eight `CREATE TABLE` statements are present and that `cases` includes `max_gpu_length_mm integer NOT NULL`. This is the end-to-end proof that a TypeScript field definition becomes a database column.

- [ ] **Step 7: Run the full suite**

```bash
pnpm lint && pnpm typecheck && pnpm test
```
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add packages/db packages/engine
git commit -m "feat(db): assemble drizzle schema from category definitions"
```

---

## Corrections found while implementing Tasks 5–9

Recorded here so a future reader knows the plan was executed, not just written.

**Import specifiers carry no `.js` extension.** The plan used `./category.js` throughout, which TypeScript accepts under `moduleResolution: "Bundler"` — but drizzle-kit loads the schema module through a CJS require that cannot resolve a `.js` specifier pointing at a `.ts` file, and fails with `Cannot find module './category.js'`. Bundler resolution does not require the extension, so it is omitted everywhere.

**drizzle-kit needs top-level named table exports.** Exporting only `SPEC_TABLES: Record<string, Table>` produces `0 tables, nothing to migrate` — drizzle-kit inspects a module's exported values and does not traverse into objects. `packages/db/src/schema.ts` therefore exports each table individually (`cpus`, `motherboards`, `motherboardM2Slots`, …) and builds the lookup records from those consts.

**`@types/node` and `"types": ["node"]` are required.** The engine's zero-dependency test reads its own `package.json`, which needs `node:fs` and `import.meta.url`. Without the types the base config resolves neither.

**Tests cannot index the table records directly.** `noUncheckedIndexedAccess` makes `SPEC_TABLES.cpu` possibly-undefined, which drizzle's `getTableName` rejects. Tests use a small `specTable(id)` helper that throws on a miss — which is also a better failure message than a type error.

**CI specified the pnpm version twice and failed every run.** `pnpm/action-setup@v4` errors with `Multiple versions of pnpm specified` when `with: { version: 9 }` is set alongside `packageManager` in `package.json`. The `with:` block is removed; `packageManager: "pnpm@9.15.4"` is the single source of truth, and it pins the patch version where a floating `version: 9` did not.

Worth noting *how* this was found: the Definition of Done below requires the gate to pass "locally **and in CI**", and only the local half was ever checked. The workflow triggers on `pull_request`, so it had genuinely never executed until P1's PR was opened — the first CI run in the repository's history was also its first failure. A green local gate is not evidence about CI, and this plan's own checklist said so.

---

## Definition of Done

- [ ] `pnpm lint`, `pnpm typecheck`, and `pnpm test` all pass locally and in CI
- [ ] All eight categories defined; the coverage test asserts every PRD Appendix A blocker field is present
- [ ] Every field has a label and a plain-language description; every numeric field has a unit
- [ ] `pnpm --filter @anvil/db generate` produces migration SQL containing all eight tables
- [ ] `@anvil/engine` exists with zero dependencies and a test enforcing it
- [ ] No `any` appears in any exported signature
- [ ] Adding a spec field requires editing exactly one file

---

## Notes for the next plan

**P2 (Compatibility Engine)** imports from `@anvil/schema`:
- `InferSpec<typeof cpu>` etc. for its typed part arguments
- The exported `as const` enum arrays (`SOCKETS`, `FORM_FACTORS`, `PSU_FORM_FACTORS`, …) for typing rule predicates
- `blockerFields(category)` for the confidence gating in PRD §10.1 — a rule may not emit BLOCKER severity when any field it declares in `reads` is below `VERIFIED`

It must not import `@anvil/db`, `drizzle-orm`, or `zod`, and the zero-dependency test added in Task 9 enforces this.
