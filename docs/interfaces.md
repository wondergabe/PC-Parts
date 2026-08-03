# Interface Ownership Registry

**Every exported symbol has exactly one owning plan and task.** Only the owner defines or changes it; every other plan imports.

Update this file **in the same commit** that adds or changes an exported symbol. See [`AGENTS.md`](../AGENTS.md) §6.

Status: `planned` = specified but not yet built · `built` = implemented and tested.

**P1 is complete** — every `@anvil/schema` symbol below is built and covered by tests, and `packages/db` generates migrations from them.

---

## `@anvil/schema` — owned by P1

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| `toSnakeCase` | `(name: string) => string` | P1.2 | built | P1.6 |
| `FieldMeta`, `NumericMeta` | interfaces | P1.3 | built | all category defs |
| `IntField`, `FloatField`, `TextField`, `BoolField`, `EnumField<V>`, `JsonField<T>` | type aliases (not interfaces — they cannot extend both the optional-flag and required-flag shapes) | P1.3 | built | P2 |
| `AnyField` | union of the above | P1.3 | built | P1.4, P1.6, P1.7 |
| `Confidence` | `"VERIFIED" \| "EXTRACTED" \| "INFERRED"` | P1.3 | built | P2, P3 |
| `int`, `float`, `text`, `bool`, `enumOf`, `json`, `textArray`, `numericArray`, `relation` | field builders, `<const O>` generics | P1.3 | built | all category defs |
| `TextArrayField`, `NumericArrayField`, `RelationField`, `ScalarField` | child-table and native-array field kinds (B1) | P1.3 | built | P1.6 |
| `CategoryDef<F>` | `{ id, label, tableName, fields }` | P1.4 | built | P1.5–P1.7, P3 |
| `defineCategory` | `<const F>(def: CategoryDef<F>) => CategoryDef<F>` | P1.4 | built | all category defs |
| `FieldType<F>` | field → value type | P1.4 | built | P1.4 |
| `InferSpec<C>` | category → row type | P1.4 | built | **P2**, P3, P6, P8 |
| `blockerFields` | `(category: CategoryDef) => string[]` | P1.4 | built | P2, P3 deploy gate |
| `toZod` | `(category) => z.ZodObject` | P1.5 | built | P3, P4 |
| `toDrizzleTable` | `(category) => PgTable` | P1.6 | built | P1.9 |
| `toChildTables` | `(category) => Record<string, PgTable>` | P1.6 | built | P1.9, P3 |
| `Facet` | range \| select \| multiselect \| toggle union | P1.7 | built | **P6** |
| `toFacets` | `(category) => Facet[]` | P1.7 | built | P6 |
| `cpu`, `gpu`, `motherboard`, `memory`, `storage`, `psu`, `pcCase`, `cooler` | `CategoryDef` instances | P1.8 | built | P2, P3, P6, P8 |
| `Cpu`, `Gpu`, `Motherboard`, `Memory`, `Storage`, `Psu`, `PcCase`, `Cooler` | row types | P1.8 | built | **P2** |
| `SOCKETS`, `FORM_FACTORS`, `PSU_FORM_FACTORS`, … | `as const` value arrays | P1.8 | built | P2 predicates, P3 extraction prompts |
| `CATEGORIES` | `{ cpu, gpu, motherboard, memory, storage, psu, case, cooler }` — `satisfies Record<string, CategoryDef>` | P1.8 | built | P2, P3, P6 |
| `CategoryId` | `"cpu" \| "gpu" \| "motherboard" \| "memory" \| "storage" \| "psu" \| "case" \| "cooler"` | P1.8 | built | P2 |

> `pcCase` is exported under that name because `case` is a reserved word. Its `id` is `"case"`.

> **`CATEGORIES` must keep `satisfies`, not an annotation.** `CategoryId` is `keyof typeof CATEGORIES`. Annotating the const `Record<string, CategoryDef>` widens that key type to `string`, so `CategoryId` silently accepts any string and every consumer keyed off it — P2's `Build` slots and `FieldRef`, `SPEC_TABLES`, P3's extraction map — loses exhaustiveness checking while still looking typed. Enforced by `packages/schema/src/categories/category-id.test.ts`, which is type-level and therefore only caught by `pnpm typecheck`.

## `@anvil/db` — owned by P3 (schema assembly in P1)

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| `SPEC_TABLES` | `Record<CategoryId, PgTable>` | P1.9 | built | P3, P4 |

## `@anvil/engine` — owned by P2

> Two entry points. `@anvil/engine` is the browser-shipped surface under a 15KB
> gzipped budget; `@anvil/engine/testing` carries fixtures, the corpus and the
> reads recorder. Keeping them separate is worth ~1.9KB — 13% of the budget —
> and is enforced by `size.test.ts`.

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| `Severity` | `"BLOCKER" \| "WARNING" \| "INFO" \| "OPTIMIZATION"` | P2.1 | built | P6, P7, P8 |
| `PartOf<S>` | `{ partId, mpn, name, specs: S, confidence }` | P2.1 | built | P7, P8 |
| `Build` | slot record; `memory`/`storage` are arrays | P2.1 | built | **P7, P8, P9** |
| `Fix` | `{ kind, category, description, constraints? }` — constraint keys name the scalar compared; dotted paths address json subfields (`"dimensionsMm.width"`) | P2.1 | built | P7 one-click fixes |
| `FieldRef` | `{ category, field }` | P2.1 | built | P2 rules |
| `Finding` | `{ ruleId, severity, title, detail, parts, fixes, downgradedFrom?, measurement? }` | P2.1 | built | **P7, P8, P9** |
| `Measurement`, `ClearanceMeasurement` | `{ kind: "clearance", actualMm, limitMm, overrunMm, actualLabel, limitLabel }` — the operands a predicate compared, carried structurally so a diagram cannot disagree with the verdict | P2.1 | built | **P5 `ClearanceDiagram`**, P7 |
| `Rule`, `RuleResult` | declarative rule contract, incl. `supersededBy` and `phase` | P2.1 | built | P2 rule files |
| `RulePhase` | `"always" \| "on_complete"` | P2.1 | built | P2 rule files |
| `COMPLETE_BUILD_CATEGORIES` | `CategoryId[]` — excludes `gpu`, which is conditionally optional | P2.1 | built | P2.3 |
| `CategoryId` | **re-export only** — owned by P1.8, not redeclared here | P2.1 | built | P2 rules, P7, P8 |
| `hasRequired` | `(build, CategoryId[]) => boolean` | P2.2 | built | P2.3 |
| `confidenceOf` | `(build, FieldRef) => Confidence` | P2.2 | built | P2.3 |
| `m2DriveCount`, `sataDeviceCount`, `bayCounts` | `(build) => number` / counts | P2.2 | built | P2.8 |
| `aCpu`…`aCooler`, `aBuild`, `unverify` | fixture factories — imported from **`@anvil/engine/testing`**, not the package root | P2.2 | built | **P7, P8 tests** |
| `recordReads`, `observedReads`, `declaredReads` | **`@anvil/engine/testing`** — Proxy-based read introspection — observes which spec fields a predicate touches, including through helpers | P2.3 | built | P2 rule tests |
| `CORPUS`, `CorpusCase` | **`@anvil/engine/testing`** — 50-case golden corpus; exact-set assertions on BLOCKER and WARNING | P2.12 | built | P2.12, **P8** |
| `evaluate` | `(build, rules?) => Finding[]` | P2.3 | built | **P7, P8, P9** |
| `evaluateRule` | `(build, rule) => Finding[]` — use in rule tests; `evaluate(build, [rule])` is prohibited there | P2.3 | built | P2 rule tests |
| `ALL_RULES` | `Rule[]` | P2.3 | built | P2.3 default arg |
| `PowerEstimate` | `{ loadW, recommendedPsuW, breakdown }` | P2.4 | built | **P7 wattage meter** |
| `estimateLoad` | `(build) => PowerEstimate` | P2.4 | built | P2.7, P7, P8 |
| `fanCount` | `(build) => number` | P2.4 | built | P2.8 |
| `STANDARD_WATTAGES` | `readonly number[]` | P2.4 | built | P8 |
| `LOAD_ESTIMATE_READS` | `readonly FieldRef[]` — every field `estimateLoad` touches; any rule calling it must spread this into its `reads` | P2.4 | built | P2.7 |
| `estimateTransientPeakW` | `(build) => number \| null` — the GPU's momentary peak in watts; `null` with no card | P2.4 | built | **P5 `WattageMeter`**, P2.7 |
| `TRANSIENT_ESTIMATE_READS` | `readonly FieldRef[]` — **deliberately not part of `LOAD_ESTIMATE_READS`**; folding it in would gate the `PSU_WATTAGE_MIN` BLOCKER on `transientMultiplier`, which is rarely VERIFIED | P2.4 | built | P2.7 |
| `MountPosition`, `Assignment`, `Conflict`, `Feasibility` | layout solver types | P2.10 | built | **P7** renders the assignment |
| `solveLayout` | `(build) => Feasibility` — the only place independent case maxima are composed | P2.10 | built | P2 layout rules, **P8** |
| `LAYOUT_READS` | `readonly FieldRef[]` — every field `solveLayout` touches; any rule calling it must spread this | P2.10 | built | P2.10 rules |
| `PLATFORM_RULES` | `Rule[]` — 6 BLOCKER platform rules | P2.5 | built | P2.3 |
| `CLEARANCE_RULES` | `Rule[]` — 9 BLOCKER + 2 WARNING clearance rules | P2.6 | built | P2.3 |
| `POWER_RULES` | `Rule[]` — 5 BLOCKER, 2 WARNING, 1 OPTIMIZATION | P2.7 | built | P2.3 |
| `STORAGE_RULES` | `Rule[]` — 4 BLOCKER + 6 WARNING; owns M.2 slot assignment | P2.8 | built | P2.3 |
| `ELECTRICAL_RULES` | `Rule[]` — 3 BLOCKER + 4 WARNING; two are no-POST failures | P2.9 | built | P2.3 |
| `LAYOUT_RULES` | `Rule[]` — `CASE_LAYOUT_FEASIBILITY` (BLOCKER), `RADIATOR_VRM_CONFLICT` (WARNING) | P2.10 | built | P2.3 |
| `ADVISORY_RULES` | `Rule[]` — 10 INFO + 2 OPTIMIZATION | P2.11 | built | P2.3 |

## `@anvil/solver` — owned by P8

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| `BuildIntent` | structured intent contract (PRD §13.2) | P8 | planned | **P9** |
| `solve` | `(intent, catalog) => SolverResult` | P8 | planned | P9 |
| `SolverResult` | `{ build } \| { infeasible, bindingConstraint }` | P8 | planned | P9 |
| `BUDGET_PROFILES` | versioned allocation profiles | P8 | planned | P8 tests |

> The three OPTIMIZATION rules moved out of P2 — `BUDGET_MISALLOCATION`, `BETTER_VALUE_AVAILABLE`, `CPU_GPU_IMBALANCE` — are owned here, because they need prices and budget profiles the pure engine cannot have.

## `@anvil/sources` — owned by P4

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| `PriceSource` | `{ id, type, fetchOffers, health }` | P4 | planned | `apps/worker` |
| `RawOffer`, `SourceHealth`, `PartRef` | ingestion types | P4 | planned | `apps/worker` |

## `@anvil/ui` — owned by P5

| Symbol | Signature | Task | Status | Consumed by |
|---|---|---|---|---|
| design tokens, primitives, motion utilities | — | P5 | planned | P6, P7, P9 |
| `SeverityBadge` | icon + colour + text label, never colour alone | P5 | planned | P7 |
| `ClearanceDiagram` | 2D SVG to-scale clearance visual | P5 | planned | P7 |
| `WattageMeter` | consumes `PowerEstimate` | P5 | planned | P7 |

---

## Change protocol

1. Check this registry **before** defining any exported symbol.
2. If another plan owns it, import it — never redefine.
3. To change an owned interface: raise it as a change to the owning plan, update this registry and the owning plan's `Interfaces` block in the same commit, then update consumers.
4. A near-duplicate symbol in two packages is a defect, not a style choice. Cross-plan type drift is the primary integration risk when work is split across agents.
