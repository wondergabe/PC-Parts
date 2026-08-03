# P2 — Compatibility Engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `packages/engine` — a pure, zero-dependency, isomorphic `evaluate(build) → Finding[]` implementing every compatibility rule in PRD Appendix B plus the power estimation model in PRD §10.3.

**Architecture:** Rules are declarative objects (`id`, `severity`, `requires`, `reads`, `evaluate`) collected into a flat registry. A runner skips rules whose required categories are absent, executes the rest, and applies confidence gating — a rule may not emit BLOCKER severity when any field it declares in `reads` is below `VERIFIED` (PRD §10.1). Everything is a pure function over plain data, so the whole engine is testable with fixtures and needs no database, no network, and no UI.

**Tech Stack:** TypeScript 5.7 (strict) · Vitest · fast-check (dev-only) · **zero runtime dependencies**

**Source spec:** [`docs/PRD.md`](../PRD.md) §10.1–10.4, Appendix B
**Depends on:** P1 (type-only imports from `@anvil/schema`)

---

## Global Constraints

Every task's requirements implicitly include this section, in addition to P1's global constraints which still apply.

- **Zero runtime dependencies.** (PRD §14.1) `@anvil/schema` and `fast-check` are `devDependencies` only. Every import of a non-relative specifier must be `import type`, enforced by a test in Task 1.
- **Every function in this package is pure.** No `Date.now()`, no `Math.random()`, no I/O, no mutation of inputs. Same build in, same findings out, always.
- **No rule may emit BLOCKER when any field it reads is below `VERIFIED`.** It downgrades to WARNING and sets `downgradedFrom`. (PRD §10.1, §11.4)
- **Every finding carries exact numbers.** "Cooler is 165mm; this case fits 160mm — 5mm too tall", never "cooler too tall". (PRD §9.3)
- **Every finding title is readable by a first-time builder.** Jargon belongs in `detail`, never in `title`. (PRD §5.1, §9.3)
- **Every rule declares `reads` exhaustively.** It is what drives confidence gating and the P3 coverage gate; a missing entry is a silent correctness bug.
- **Bundle budget: 15KB gzipped.** Measured in Task 10.

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/engine/src/types.ts` | `Build`, `PartOf<S>`, `Finding`, `Fix`, `Rule`, `Severity`, `Confidence` |
| `packages/engine/src/build.ts` | Build accessors — `hasRequired`, `confidenceOf`, `allParts`, drive counting |
| `packages/engine/src/runner.ts` | `evaluate(build)`, confidence gating, severity ordering |
| `packages/engine/src/power.ts` | `estimateLoad(build)` — PRD §10.3 |
| `packages/engine/src/rules/platform.ts` | Socket, memory, graphics-present, cooler-socket rules |
| `packages/engine/src/rules/clearance.ts` | All physical fit rules |
| `packages/engine/src/rules/power.ts` | Wattage, connector, transient rules |
| `packages/engine/src/rules/storage.ts` | M.2, SATA, bay, lane-muxing, header rules |
| `packages/engine/src/rules/advisory.ts` | INFO and OPTIMIZATION rules |
| `packages/engine/src/rules/index.ts` | `ALL_RULES` registry |
| `packages/engine/src/testing/fixtures.ts` | Part and build factories (exported — P7 and P8 reuse them) |
| `packages/engine/src/testing/corpus.ts` | The 50-build golden corpus |
| `packages/engine/src/index.ts` | Public exports |

---

## Revision 2 — 2026-08-01, after adversarial review

The tasks below have been corrected in place. This list exists so anyone who read revision 1 knows what moved.

**Structural (affects every rule):**

| # | Change | Task |
|---|---|---|
| A1 | `confidenceOf` inspected only the **first** item in list slots. Two drives, one unverified, and a BLOCKER still fired on unverified data — defeating the gating invariant entirely | 2 |
| A2 | Rule suppression was written *inside* predicates (`return null` when a more specific rule owns the fault). This silently breaks under `evaluate(build, subset)`, which is how **every rule test calls it**. Replaced with declarative `supersededBy` metadata resolved by the runner | 1, 3 |
| A3 | Rules had no way to say "only check this on a complete build," so `GRAPHICS_PRESENT` fired on a CPU-only build | 1, 3 |
| A4 | Added `evaluateRule()` test helper. Calling `evaluate(build, [oneRule])` directly is now prohibited in rule tests — it is the exact call shape that hid A2 | 3 |

**Rule-level:**

| # | Change | Task |
|---|---|---|
| A5 | **`MEM_CHANNEL_CONFIG` deleted.** Three DIMMs on a dual-channel CPU work. This was a false BLOCKER — the single worst failure mode this engine has. Replaced by `MEM_ASYMMETRIC_POPULATION` (INFO) | 5, 9 |
| A6 | `MEM_TYPE_MATCH` checked `memory[0]` only; a second mismatched kit was ignored | 5 |
| A7 | `GRAPHICS_PRESENT` now `phase: "on_complete"`, and checks the motherboard actually has display outputs (absorbs the `IGPU_DISPLAY_PATH` gap) | 5 |
| A8 | `MEM_MODULE_HEIGHT` → WARNING. Tower-cooler fans are height-adjustable, trading RAM clearance against total height, so a strict comparison produces false blockers | 6 |
| A9 | `CASE_EXPANSION_SLOTS` **deleted** — it duplicated `CLEARANCE_GPU_SLOTS`. Returns when expansion cards become a category | 6 |
| A10 | `PSU_FORM_FACTOR` no longer blocks SFX/SFX-L in ATX bays; those ship with adapter brackets. Only genuinely impossible directions block | 6 |
| A11 | `GPU_LENGTH_WITH_FANS` escalates to BLOCKER when the chosen AIO can *only* mount at the front | 6 |
| A12 | `RADIATOR_THICKNESS` chose the numerically deepest mount even when that mount is unusable | 6 |
| A13 | `PSU_OVERSIZED` → OPTIMIZATION. Excess capacity is a cost inefficiency, not a risk | 7 |
| A14 | `estimateLoad` silently capped recommendations at 1600W, so a 2000W need returned 1600W — an unsafe number presented as a recommendation | 4 |
| A15 | `M2_FORM_FACTOR` validated length only; 2280 SATA and 2280 NVMe are not interchangeable | 8 |
| A16 | `dimensionsMm` had no canonical axis definition, so `MB_DIMENSIONS_CASE` could compare the wrong dimension | 6 |
| A17 | New Task 10: **layout feasibility**. Independent case maxima do not compose | 10 ✅ |

---

## Two spec corrections this plan makes

Writing the rules surfaced two problems in the PRD that must be resolved here rather than discovered mid-implementation.

**1. `MB_DIMENSIONS_CASE` cannot be implemented as specified.** PRD Appendix B requires checking motherboard physical dimensions against case standoffs to catch E-ATX variance, but Appendix A gives the case no width field to check against. **Amendment to P1:** add to `packages/schema/src/categories/case.ts`:

```ts
maxMotherboardWidthMm: int({
  label: "Max motherboard width",
  description: "The widest motherboard that fits. E-ATX boards vary and some are too wide for cases that claim E-ATX support.",
  unit: "mm",
  group: "Compatibility",
  blocker: true,
}),
```

Add `"max_motherboard_width_mm"` to the `case` entry in P1's `REQUIRED_BLOCKER_FIELDS` coverage test. Do this before Task 6.

**2. Three OPTIMIZATION rules do not belong in this package.** `BUDGET_MISALLOCATION`, `BETTER_VALUE_AVAILABLE`, and `CPU_GPU_IMBALANCE` all require live prices, budget profiles, or performance data. The engine is pure and catalog-free by design, so they move to **P8 (Solver)**, which already holds the budget profiles they need. `STORAGE_UNDERSIZED` and `UPGRADE_PATH_LIMITED` stay here — they need only spec fields.

This plan therefore implements **30 BLOCKER, 16 WARNING, 8 INFO, and 2 OPTIMIZATION rules = 56**, with 3 deferred to P8.

---

## Task 1: Package setup and the purity guard

**Files:**
- Modify: `packages/engine/package.json`
- Create: `packages/engine/src/types.ts`
- Test: `packages/engine/src/purity.test.ts`

**Interfaces:**
- Consumes: `InferSpec`, category types from `@anvil/schema` (type-only)
- Produces: `Severity`, `Confidence`, `PartOf<S>`, `Build`, `Finding`, `Fix`, `FieldRef`, `Rule`, `RuleResult`

- [x] **Step 1: Add dev dependencies**

`packages/engine/package.json` — `dependencies` stays empty, which the P1 Task 9 test already enforces:

```json
{
  "name": "@anvil/engine",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "dependencies": {},
  "devDependencies": {
    "@anvil/schema": "workspace:*",
    "fast-check": "^3.23.1"
  }
}
```

- [x] **Step 2: Write the failing purity test**

`packages/engine/src/purity.test.ts`:
```ts
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

describe("engine purity", () => {
  const files = sourceFiles(SRC);

  it("finds source files to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("imports external packages as types only", () => {
    const external = /^\s*import\s+(?!type\b)[^;]*?from\s+["'](?![./])([^"']+)["']/gm;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const offenders = [...source.matchAll(external)].map((m) => m[1]);
      expect(offenders, `${file} has runtime imports: ${offenders.join(", ")}`).toEqual([]);
    }
  });

  it("uses no non-deterministic globals", () => {
    const banned = [/\bDate\.now\(/, /\bMath\.random\(/, /\bnew Date\(/];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const pattern of banned) {
        expect(pattern.test(source), `${file} uses ${pattern}`).toBe(false);
      }
    }
  });
});
```

This is the plan's most important test and it looks like housekeeping. The engine ships to the browser on the builder route under a 250KB budget (PRD §16.1), and one careless `import { z } from "zod"` months from now silently blows it. Determinism matters for the same reason it matters in P8 — identical input must produce identical findings, or the golden corpus in Task 10 becomes flaky and stops being trusted.

- [x] **Step 3: Run the test to verify it fails**

```bash
pnpm install
pnpm vitest run packages/engine/src/purity.test.ts
```
Expected: FAIL on "finds source files to check" — only `index.ts` exists and the glob finds it, so this may pass; the meaningful failure arrives once `types.ts` lands. Confirm the suite runs.

> **Correction, found while implementing.** It passed, 3/3 — and the step as
> written has no way to fail, because a guard test asserts a *constraint* rather
> than a behaviour. There is no red state to observe: `index.ts` was already
> clean, and adding `types.ts` keeps it clean, so this test is green on every
> commit it will ever see. The instruction "run it to verify it fails" is not
> satisfiable here, and ticking it on a green run would record a step nobody
> performed.
>
> What was done instead, and what every future guard test in this plan should
> do: **violate the constraint on purpose and watch the guard bite.** A
> temporary `purity-probe.ts` containing a runtime `import fc from "fast-check"`
> and a `Date.now()` call failed both checks, each naming the offending file and
> import, and was then deleted. That is the guard-test equivalent of the red
> step, and it is the only thing that distinguishes a working guard from a
> regex that matches nothing.

- [x] **Step 4: Write the core types**

`packages/engine/src/types.ts`:
> **Correction, found while implementing.** This snippet originally declared its
> own `CategoryId` union. `docs/interfaces.md` assigns that symbol to **P1.8**,
> and AGENTS.md §6 says the owner defines it and everyone else imports — so the
> engine re-exports P1's rather than forking a second copy.
>
> P1's version was too loose to import as-is: `CATEGORIES` was annotated
> `Record<string, CategoryDef>`, which widened `keyof typeof CATEGORIES` to
> plain `string`. Fixed at the owner (`satisfies` instead of an annotation), not
> worked around here. See the `fix(schema)` commit preceding this task.

```ts
import type {
  CategoryId, Cooler, Cpu, Gpu, Memory, Motherboard, PcCase, Psu, Storage,
} from "@anvil/schema";

export type Severity = "BLOCKER" | "WARNING" | "INFO" | "OPTIMIZATION";
export type Confidence = "VERIFIED" | "EXTRACTED" | "INFERRED";

/** Re-exported from `@anvil/schema`, which owns it (P1.8). */
export type { CategoryId };

/** One selected part, with per-field provenance for confidence gating. */
export interface PartOf<S> {
  partId: string;
  /**
   * Manufacturer part number. Lives on the `parts` table, not in any
   * category's spec fields, so it is carried here rather than in `specs`.
   * CPU_BOARD_FIRMWARE_SUPPORT matches board support lists against it.
   */
  mpn: string;
  name: string;
  specs: S;
  confidence: Partial<Record<keyof S & string, Confidence>>;
}

/**
 * A build in progress. Every slot is optional — rules are skipped, never
 * failed, when their required parts are absent (PRD §10.1).
 */
export interface Build {
  cpu?: PartOf<Cpu>;
  cooler?: PartOf<Cooler>;
  motherboard?: PartOf<Motherboard>;
  memory: PartOf<Memory>[];
  storage: PartOf<Storage>[];
  gpu?: PartOf<Gpu>;
  psu?: PartOf<Psu>;
  case?: PartOf<PcCase>;
}

/** A concrete way to resolve a finding, rendered as a one-click action by P7. */
export interface Fix {
  kind: "swap" | "remove" | "add";
  category: CategoryId;
  /** Plain-language instruction, e.g. "Choose a cooler under 160mm tall". */
  description: string;
  /** Field constraints P7 applies to the catalog to find real replacements. */
  constraints?: Record<string, { lte?: number; gte?: number; oneOf?: string[] }>;
}

export interface FieldRef {
  category: CategoryId;
  field: string;
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  /** Plain language, no jargon. Shown as the headline. */
  title: string;
  /** Exact numbers and the reason. Shown in the expandable detail. */
  detail: string;
  parts: string[];
  fixes: Fix[];
  /** Set when confidence gating reduced the severity (PRD §10.1). */
  downgradedFrom?: Severity;
}

/** What a rule returns when it fires. `null` means the check passed. */
export interface RuleResult {
  title: string;
  detail: string;
  parts: string[];
  fixes?: Fix[];
}

/**
 * When a rule runs.
 * - "always": on every build mutation, including partial builds.
 * - "on_complete": only when every required category is filled. Completeness
 *   checks must not shout at a user who has selected one part (A3).
 */
export type RulePhase = "always" | "on_complete";

export interface Rule {
  id: string;
  severity: Severity;
  /** The rule is skipped unless every listed category is present. */
  requires: CategoryId[];
  /** Every spec field read. Drives confidence gating and the P3 coverage gate. */
  reads: FieldRef[];
  /** Defaults to "always". */
  phase?: RulePhase;
  /**
   * Rule IDs that own the same underlying fault more specifically. If any of
   * them fires, this rule's finding is dropped by the runner (A2).
   *
   * This MUST be declared here rather than implemented as an early `return
   * null` inside the predicate. A predicate cannot know whether the owning
   * rule fired, and self-suppression silently breaks whenever `evaluate` is
   * called with a subset of rules — which is how every rule test calls it.
   */
  supersededBy?: string[];
  evaluate: (build: Build) => RuleResult | null;
}

/**
 * Categories that must be present for a build to count as complete.
 *
 * `gpu` is deliberately excluded: it is conditionally optional when the CPU
 * has integrated graphics. Including it would mean a GPU-less build never
 * counts as complete, so `GRAPHICS_PRESENT` — the very rule that exists to
 * check that case — could never fire.
 */
export const COMPLETE_BUILD_CATEGORIES: CategoryId[] = [
  "cpu", "cooler", "motherboard", "memory", "storage", "psu", "case",
];
```

- [x] **Step 5: Run the test**

```bash
pnpm vitest run packages/engine/src/purity.test.ts
```
Expected: PASS, 3 tests. The `@anvil/schema` import is `import type`, so the external-import check passes.

- [x] **Step 6: Commit**

```bash
git add packages/engine
git commit -m "feat(engine): add core types and purity guard tests"
```

---

## Task 2: Build accessors and test fixtures

**Files:**
- Create: `packages/engine/src/build.ts`
- Create: `packages/engine/src/testing/fixtures.ts`
- Test: `packages/engine/src/build.test.ts`

**Interfaces:**
- Consumes: `Build`, `PartOf`, `CategoryId`, `Confidence`, `FieldRef`
- Produces:
  - `hasRequired(build, categories): boolean`
  - `confidenceOf(build, ref): Confidence` — defaults to `"INFERRED"` when absent
  - `sataDeviceCount(build): number`, `m2DriveCount(build): number`
  - `bayCounts(build): { small: number; large: number }`
  - Fixtures: `aCpu`, `aGpu`, `aMotherboard`, `aMemory`, `aStorage`, `aPsu`, `aCase`, `aCooler`, `aBuild`, `unverify`

The fixtures are exported from the package, not confined to tests. P7's builder tests and P8's solver tests both need realistic build objects, and one shared factory set is what stops three subtly different notions of "a valid build" appearing across three plans.

- [x] **Step 1: Write the failing test**

`packages/engine/src/build.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { bayCounts, confidenceOf, hasRequired, m2DriveCount, sataDeviceCount } from "./build.js";
import { aBuild, aStorage, unverify } from "./testing/fixtures.js";

describe("hasRequired", () => {
  it("is true when every category is present", () => {
    expect(hasRequired(aBuild(), ["cpu", "motherboard"])).toBe(true);
  });

  it("is false when a category is missing", () => {
    expect(hasRequired(aBuild({ gpu: undefined }), ["gpu"])).toBe(false);
  });

  it("treats empty list slots as absent", () => {
    expect(hasRequired(aBuild({ memory: [] }), ["memory"])).toBe(false);
  });
});

describe("confidenceOf", () => {
  it("returns the declared confidence", () => {
    const build = aBuild();
    expect(confidenceOf(build, { category: "cpu", field: "socket" })).toBe("VERIFIED");
  });

  it("returns INFERRED when the field has no recorded confidence", () => {
    expect(confidenceOf(aBuild(), { category: "cpu", field: "unknownField" })).toBe("INFERRED");
  });

  it("returns INFERRED when the part is absent", () => {
    expect(confidenceOf(aBuild({ gpu: undefined }), { category: "gpu", field: "lengthMm" })).toBe("INFERRED");
  });

  it("reflects unverify()", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu!, "socket");
    expect(confidenceOf(build, { category: "cpu", field: "socket" })).toBe("EXTRACTED");
  });

  // A1 — the regression that matters. Reading only the first list item let a
  // BLOCKER fire on unverified data whenever the unverified part wasn't first.
  it("returns the LOWEST confidence across every part in a list slot", () => {
    const verified = aStorage();
    const unverified = unverify(aStorage(), "formFactor");
    const ref = { category: "storage", field: "formFactor" } as const;

    expect(confidenceOf(aBuild({ storage: [verified, unverified] }), ref)).toBe("EXTRACTED");
    // The order must not matter. Before the fix, this case passed and the one
    // above did not — which is precisely why the bug was invisible.
    expect(confidenceOf(aBuild({ storage: [unverified, verified] }), ref)).toBe("EXTRACTED");
  });

  it("returns VERIFIED only when every part in the slot is verified", () => {
    const ref = { category: "storage", field: "formFactor" } as const;
    expect(confidenceOf(aBuild({ storage: [aStorage(), aStorage()] }), ref)).toBe("VERIFIED");
  });
});

describe("device counting", () => {
  it("counts SATA devices across storage", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(sataDeviceCount(build)).toBe(1);
    expect(m2DriveCount(build)).toBe(1);
  });

  it("counts drive bays by physical size", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "SATA III", formFactor: '3.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(bayCounts(build)).toEqual({ small: 1, large: 1 });
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/build.test.ts
```
Expected: FAIL — `Failed to resolve import "./build.js"`.

- [x] **Step 3: Write the accessors**

`packages/engine/src/build.ts`:
```ts
import type { Build, CategoryId, Confidence, FieldRef, PartOf } from "./types.js";

const LIST_SLOTS = new Set<CategoryId>(["memory", "storage"]);

function slot(build: Build, category: CategoryId): unknown {
  return (build as unknown as Record<string, unknown>)[category];
}

/** True when every listed category has at least one selected part. */
export function hasRequired(build: Build, categories: CategoryId[]): boolean {
  return categories.every((category) => {
    const value = slot(build, category);
    if (LIST_SLOTS.has(category)) return Array.isArray(value) && value.length > 0;
    return value !== undefined;
  });
}

const CONFIDENCE_RANK: Record<Confidence, number> = {
  VERIFIED: 2,
  EXTRACTED: 1,
  INFERRED: 0,
};

/**
 * Provenance of a spec field across EVERY part in the category.
 *
 * Returns the LOWEST confidence found. A build with two drives has two
 * independent provenance records, and a rule reading `storage.formFactor`
 * reads it from both — so the weakest one governs.
 *
 * Reading only the first item (A1) let a BLOCKER fire on unverified data
 * whenever the unverified part was not first in the list, which defeats the
 * gating invariant in PRD §10.1 without any visible symptom.
 *
 * Absent parts and unrecorded fields are INFERRED — the conservative answer.
 */
export function confidenceOf(build: Build, ref: FieldRef): Confidence {
  const value = slot(build, ref.category);
  const parts = (
    Array.isArray(value) ? value : value === undefined ? [] : [value]
  ) as PartOf<unknown>[];

  if (parts.length === 0) return "INFERRED";

  let lowest: Confidence = "VERIFIED";
  for (const part of parts) {
    const found = part.confidence[ref.field as never] ?? "INFERRED";
    if (CONFIDENCE_RANK[found] < CONFIDENCE_RANK[lowest]) lowest = found;
  }
  return lowest;
}

const M2_FORM_FACTORS = new Set(["2230", "2242", "2260", "2280", "22110"]);

export function m2DriveCount(build: Build): number {
  return build.storage.filter((d) => M2_FORM_FACTORS.has(d.specs.formFactor)).length;
}

export function sataDeviceCount(build: Build): number {
  return build.storage.filter((d) => d.specs.interface.startsWith("SATA")).length;
}

/** Drives needing a physical mounting bay, split by size. */
export function bayCounts(build: Build): { small: number; large: number } {
  let small = 0;
  let large = 0;
  for (const drive of build.storage) {
    if (drive.specs.formFactor === '2.5"') small += 1;
    if (drive.specs.formFactor === '3.5"') large += 1;
  }
  return { small, large };
}
```

- [x] **Step 4: Write the fixtures**

> **Correction, found while implementing. The snippet below is wrong in eight
> places and must not be copied verbatim.** It was written against an assumed
> schema; P1 built a different one. Measured against the real definitions:
>
> | Category | Drift |
> |---|---|
> | `cpu` | missing `supportedModuleClasses` (a **blocker** field) and `releaseNotes` |
> | `gpu` | missing `connectorTypes`; `outputs` is a `textArray` of plain strings, not `{type, version, count}` objects |
> | `motherboard` | invents `rearIo`; missing `cpuSupport` and `shippedBiosVersion`; the m2 child key is `slotKey`, not `key`; `supportedSpeedsMts` is a `textArray` of strings, not numbers |
> | `memory` | invents `registered`; missing `moduleClass` (a **blocker** field) |
> | `psu` | missing `connectorTypes`; `connectors` is a relation **array** of `{type, count}`, not a keyed object |
> | `case` | invents `fanMounts`; missing `sidePanelClearanceMm`, `cagesBlockFrontRadiator`, `lightingConnector`, `frontPanelMaterial`; `radiatorSupport` is a relation **array** of `{position, sizes, maxThicknessMm}`, not an object keyed by position |
>
> Two of those are blocker fields, and two are relations modelled as the wrong
> shape entirely — which would have propagated into every rule in Tasks 6–8 that
> reads a radiator mount or a PSU connector.
>
> **The root cause is the `as Cpu` cast on each factory, and it must be removed.**
> A cast makes any of the drift above compile silently. The implemented version
> spells out every field and pins the generic — `verified<Cpu>("cpu", {…})` —
> because that combination is what makes `pnpm typecheck` catch drift in *both*
> directions. This was verified rather than assumed:
>
> - Deleting a required field → `TS2322: PartOf<{…}> is not assignable to PartOf<Cpu>` ✓
> - Adding a field that does not exist → **not caught** with the generic inferred,
>   because inference skips excess-property checking. With `verified<Cpu>` written
>   explicitly the literal becomes contextually typed and it fails with
>   `TS2353: 'inventedField' does not exist in type 'Cpu'` ✓
>
> That asymmetry is the whole reason this drift survived being written down. A
> fixture set that only catches *missing* fields cannot catch an *invented* one,
> and three of the six drifts above are invented fields.

`packages/engine/src/testing/fixtures.ts`:
```ts
import type {
  Cooler, Cpu, Gpu, Memory, Motherboard, PcCase, Psu, Storage,
} from "@anvil/schema";
import type { Build, Confidence, PartOf } from "../types.js";

let seq = 0;
/** Deterministic id generator — no randomness, so the corpus stays stable. */
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

/** Every field VERIFIED by default, so blocker rules fire unless a test says otherwise. */
function verified<S extends object>(prefix: string, specs: S): PartOf<S> {
  const confidence: Record<string, Confidence> = {};
  for (const key of Object.keys(specs)) confidence[key] = "VERIFIED";
  return {
    partId: nextId(prefix),
    mpn: `${prefix.toUpperCase()}-MPN`,
    name: `${prefix} fixture`,
    specs,
    confidence: confidence as never,
  };
}

/** Downgrades named fields so a test can exercise confidence gating. */
export function unverify<S extends object>(
  part: PartOf<S>,
  ...fields: (keyof S & string)[]
): PartOf<S> {
  const confidence = { ...part.confidence };
  for (const field of fields) confidence[field] = "EXTRACTED";
  return { ...part, confidence };
}

export function aCpu(overrides: Partial<Cpu> = {}): PartOf<Cpu> {
  return verified("cpu", {
    socket: "AM5", microarchitecture: "Zen 5", codename: "Granite Ridge",
    pCores: 8, eCores: 0, threads: 16, baseClockMhz: 4200, boostClockMhz: 5400,
    tdpW: 65, pptW: 88, l2CacheKb: 8192, l3CacheKb: 32768,
    memoryTypes: ["DDR5"], maxMemorySpeedMts: 5600, memoryChannels: 2,
    maxMemoryGb: 192, eccSupport: false, integratedGraphics: "Radeon Graphics",
    pcieVersion: "5.0", pcieLanes: 24, includedCooler: false, unlocked: true,
    lithographyNm: 4, ...overrides,
  } as Cpu);
}

export function aGpu(overrides: Partial<Gpu> = {}): PartOf<Gpu> {
  return verified("gpu", {
    chipset: "Fixture GPU", vramGb: 16, vramType: "GDDR7", vramBusBits: 256,
    boostClockMhz: 2600, tbpW: 320, transientMultiplier: 1.6, recommendedPsuW: 750,
    lengthMm: 300, heightMm: 130, thicknessMm: 60, slotWidth: 3,
    powerConnectors: [{ type: "12v_2x6", count: 1 }],
    outputs: [{ type: "DisplayPort", version: "2.1", count: 3 }],
    pcieInterface: "PCIe 5.0 x16", fanCount: 3, ...overrides,
  } as Gpu);
}

export function aMotherboard(overrides: Partial<Motherboard> = {}): PartOf<Motherboard> {
  return verified("mb", {
    socket: "AM5", chipset: "B850", formFactor: "ATX", memoryType: "DDR5",
    memorySlots: 4, maxMemoryGb: 192, supportedSpeedsMts: [4800, 5600, 6000],
    m2Slots: [
      { key: "M", lengths: ["2280"], protocols: ["nvme"], pcieGen: 5, laneSource: "cpu", sharedWith: [] },
      { key: "M", lengths: ["2280", "2260"], protocols: ["nvme", "sata"], pcieGen: 4, laneSource: "chipset", sharedWith: ["sata_5", "sata_6"] },
    ],
    sataPorts: 4,
    pcieSlots: [{ physical: "x16", electrical: 16, gen: 5, bifurcation: true }],
    vrmPhases: 12, rearIo: {}, wifiStandard: "Wi-Fi 7", ethernetGbps: 2.5,
    internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 3, rgb: 1 },
    biosFlashback: true, dimensionsMm: { width: 244, depth: 305 },
    displayOutputs: ["HDMI 2.1", "DisplayPort 1.4"],
    epsConnectorsRequired: 1, ...overrides,
  } as Motherboard);
}

export function aMemory(overrides: Partial<Memory> = {}): PartOf<Memory> {
  return verified("mem", {
    type: "DDR5", speedMts: 6000, moduleCount: 2, moduleCapacityGb: 16,
    casLatency: 30, timings: "30-36-36-96", voltageV: 1.35, ecc: false,
    registered: false, heightMm: 34, heatSpreader: true, rgb: false,
    profileType: "EXPO", ...overrides,
  } as Memory);
}

export function aStorage(overrides: Partial<Storage> = {}): PartOf<Storage> {
  return verified("ssd", {
    interface: "PCIe 4.0 x4", formFactor: "2280", capacityGb: 2000,
    nandType: "TLC", dramCache: true, seqReadMbs: 7000, seqWriteMbs: 6500,
    tbw: 1200, doubleSided: false, heatsinkIncluded: false, heatsinkHeightMm: 0,
    ...overrides,
  } as Storage);
}

export function aPsu(overrides: Partial<Psu> = {}): PartOf<Psu> {
  return verified("psu", {
    wattage: 850, efficiencyRating: "80+ Gold", atxVersion: "3.1",
    formFactor: "ATX", lengthMm: 160, modularity: "Full",
    connectors: { eps8: 2, pcie8: 2, "12v_2x6": 1, sata: 6, molex: 2 },
    fanlessMode: true, warrantyYears: 10, oemPlatform: "Fixture",
    protections: ["OCP", "OVP", "OTP"], ...overrides,
  } as Psu);
}

export function aCase(overrides: Partial<PcCase> = {}): PartOf<PcCase> {
  return verified("case", {
    motherboardSupport: ["ATX", "Micro-ATX", "Mini-ITX"],
    maxGpuLengthMm: 360, maxGpuLengthWithFrontFanMm: 330,
    maxGpuThicknessSlots: 4, maxCoolerHeightMm: 170, maxPsuLengthMm: 200,
    maxMotherboardWidthMm: 244, psuFormFactorSupport: ["ATX"],
    radiatorSupport: {
      top: { sizes: [240, 280, 360], maxThicknessMm: 55 },
      front: { sizes: [240, 360], maxThicknessMm: 60 },
    },
    bays25: 2, bays35: 2,
    frontIo: { usbA: 2, usbC: 1, audioJack: true },
    expansionSlots: 7,
    fanMounts: [{ position: "front", sizeMm: 120, count: 3 }],
    includedFans: 3, volumeLitres: 50, sidePanelMaterial: "Tempered glass",
    verticalGpuSupport: false, colour: "Black", ...overrides,
  } as PcCase);
}

export function aCooler(overrides: Partial<Cooler> = {}): PartOf<Cooler> {
  return verified("cooler", {
    type: "air", heightMm: 158, socketSupport: ["AM5", "LGA1851"],
    tdpRatingW: 250, radiatorSizeMm: 0, radiatorThicknessMm: 0,
    fanThicknessMm: 25, ramClearanceMm: 45, ramClearanceHeightLimitMm: 44,
    offsetDesign: true, noiseDba: 24.5, fanCount: 2, fanSizeMm: 140,
    backplateRequired: true, ...overrides,
  } as Cooler);
}

/** A complete, fully valid build. Override only what a test cares about. */
export function aBuild(overrides: Partial<Build> = {}): Build {
  return {
    cpu: aCpu(), cooler: aCooler(), motherboard: aMotherboard(),
    memory: [aMemory()], storage: [aStorage()], gpu: aGpu(),
    psu: aPsu(), case: aCase(), ...overrides,
  };
}
```

`aBuild()` must return a build with **zero findings**. Every rule test in Tasks 5–9 works by breaking exactly one thing, so if the baseline is not clean the failures are meaningless. Task 3 Step 7 asserts this.

- [x] **Step 5: Run the test**

```bash
pnpm vitest run packages/engine/src/build.test.ts
```
Expected: PASS, 9 tests.

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/build.ts packages/engine/src/build.test.ts packages/engine/src/testing
git commit -m "feat(engine): add build accessors and shared test fixtures"
```

---

## Task 3: The rule runner and confidence gating

**Files:**
- Create: `packages/engine/src/runner.ts`
- Create: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/runner.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, `Finding`, `hasRequired`, `confidenceOf`
- Produces:
  - `evaluate(build: Build, rules?: Rule[]): Finding[]` — severity-ordered
  - `ALL_RULES: Rule[]` — starts empty, filled by Tasks 5–9

- [x] **Step 1: Write the failing test**

> **Corrections, found while implementing.** Four, none of which affect the
> design — but the first two stop the snippets compiling, so they matter to
> anyone copying them.
>
> 1. **The test snippet uses `ALL_RULES` in the `supersededBy` block but never
>    imports it.** Add `import { ALL_RULES } from "./rules/index"`.
> 2. **The runner snippet calls `COMPLETE_BUILD_CATEGORIES` in `applies()` but
>    only imports types from `./types`.** It is a value, so it needs a value
>    import alongside the `import type` line.
> 3. **"Expected: PASS, 8 tests" is wrong** — the file as written has 8 `it`
>    blocks in the `evaluate` describe alone, plus 4 for `supersededBy` and 2 for
>    `phase`. The implemented version has **19**, having added: a tie-break test
>    proving equal-severity findings sort by `ruleId` (without it the
>    determinism test passes even if the secondary sort is deleted), a case
>    where an *unrequested* owner stays silent and the dependent must survive,
>    an `on_complete` rule firing on a GPU-less build, and two for `evaluateRule`
>    — which the plan produces and the registry lists, but which the snippet
>    never tests.
> 4. **`index.ts` still held P1's `ENGINE_PACKAGE_VERSION` placeholder.** Nothing
>    imported it; replaced wholesale by Step 6.
>
> The A2 mechanism was verified by removing it rather than by reading it:
> replacing the `suppressionOnly` lookup with an empty array fails exactly the
> two subset tests and no others. A suppression net that has only been seen
> green would not distinguish a working runner from one that ignores
> `supersededBy` entirely whenever the owner sits outside the subset — which is
> every rule test in Tasks 5–11.

`packages/engine/src/runner.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluate } from "./runner.js";
import { aBuild, unverify } from "./testing/fixtures.js";
import type { Rule } from "./types.js";

const alwaysFails = (id: string, severity: Rule["severity"]): Rule => ({
  id, severity, requires: ["cpu"],
  reads: [{ category: "cpu", field: "socket" }],
  evaluate: () => ({ title: "t", detail: "d", parts: ["cpu-1"] }),
});

const needsGpu: Rule = {
  id: "NEEDS_GPU", severity: "BLOCKER", requires: ["gpu"],
  reads: [{ category: "gpu", field: "lengthMm" }],
  evaluate: () => ({ title: "t", detail: "d", parts: [] }),
};

describe("evaluate", () => {
  it("skips rules whose required categories are absent", () => {
    expect(evaluate(aBuild({ gpu: undefined }), [needsGpu])).toEqual([]);
  });

  it("runs rules whose requirements are met", () => {
    expect(evaluate(aBuild(), [needsGpu])).toHaveLength(1);
  });

  it("omits rules that pass", () => {
    const passes: Rule = { ...needsGpu, id: "PASSES", evaluate: () => null };
    expect(evaluate(aBuild(), [passes])).toEqual([]);
  });

  it("orders findings by severity", () => {
    const rules = [
      alwaysFails("A", "INFO"),
      alwaysFails("B", "BLOCKER"),
      alwaysFails("C", "OPTIMIZATION"),
      alwaysFails("D", "WARNING"),
    ];
    expect(evaluate(aBuild(), rules).map((f) => f.severity)).toEqual([
      "BLOCKER", "WARNING", "INFO", "OPTIMIZATION",
    ]);
  });

  it("downgrades BLOCKER to WARNING when a field it reads is unverified", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu!, "socket");
    const [finding] = evaluate(build, [alwaysFails("X", "BLOCKER")]);
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.downgradedFrom).toBe("BLOCKER");
    expect(finding?.detail).toContain("could not confirm");
  });

  it("does not downgrade non-BLOCKER severities", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu!, "socket");
    const [finding] = evaluate(build, [alwaysFails("X", "WARNING")]);
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.downgradedFrom).toBeUndefined();
  });

  it("defaults fixes to an empty array", () => {
    expect(evaluate(aBuild(), [alwaysFails("X", "INFO")])[0]?.fixes).toEqual([]);
  });

  it("is deterministic", () => {
    const build = aBuild();
    expect(evaluate(build)).toEqual(evaluate(build));
  });
});

// A2 — suppression must be runner metadata, not an early return inside a
// predicate. These four tests are the regression net for the bug that made
// every rule test structurally misleading.
describe("supersededBy", () => {
  const owner: Rule = {
    id: "OWNER", severity: "BLOCKER", requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    evaluate: () => ({ title: "owner", detail: "d", parts: [] }),
  };
  const ownerSilent: Rule = { ...owner, id: "OWNER", evaluate: () => null };
  const dependent: Rule = {
    id: "DEPENDENT", severity: "WARNING", requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    supersededBy: ["OWNER"],
    evaluate: () => ({ title: "dependent", detail: "d", parts: [] }),
  };

  it("drops the dependent finding when its owner fires", () => {
    const ids = evaluate(aBuild(), [owner, dependent]).map((f) => f.ruleId);
    expect(ids).toEqual(["OWNER"]);
  });

  it("keeps the dependent finding when its owner stays silent", () => {
    const ids = evaluate(aBuild(), [ownerSilent, dependent]).map((f) => f.ruleId);
    expect(ids).toEqual(["DEPENDENT"]);
  });

  it("suppresses correctly even when the owner is not in the passed subset", () => {
    // The critical case. The runner must pull OWNER from ALL_RULES to decide,
    // and must NOT emit it. Registering it here simulates that.
    const restore = [...ALL_RULES];
    ALL_RULES.push(owner);
    try {
      expect(evaluate(aBuild(), [dependent])).toEqual([]);
    } finally {
      ALL_RULES.length = 0;
      ALL_RULES.push(...restore);
    }
  });

  it("never emits a rule that was evaluated only for suppression", () => {
    const restore = [...ALL_RULES];
    ALL_RULES.push(owner);
    try {
      expect(evaluate(aBuild(), [dependent]).map((f) => f.ruleId)).not.toContain("OWNER");
    } finally {
      ALL_RULES.length = 0;
      ALL_RULES.push(...restore);
    }
  });
});

// A3 — completeness checks must not shout at a half-built machine.
describe("phase", () => {
  const completeness: Rule = {
    id: "COMPLETENESS", severity: "BLOCKER", requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    phase: "on_complete",
    evaluate: () => ({ title: "t", detail: "d", parts: [] }),
  };

  it("stays silent on a partial build", () => {
    expect(evaluate({ cpu: aBuild().cpu, memory: [], storage: [] }, [completeness])).toEqual([]);
  });

  it("fires once every category is filled", () => {
    expect(evaluate(aBuild(), [completeness])).toHaveLength(1);
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/runner.test.ts
```
Expected: FAIL — `Failed to resolve import "./runner.js"`.

- [x] **Step 3: Write the runner**

`packages/engine/src/runner.ts`:
```ts
import { confidenceOf, hasRequired } from "./build.js";
import { ALL_RULES } from "./rules/index.js";
import type { Build, Finding, Rule, Severity } from "./types.js";

const SEVERITY_ORDER: Record<Severity, number> = {
  BLOCKER: 0, WARNING: 1, INFO: 2, OPTIMIZATION: 3,
};

const UNVERIFIED_NOTE =
  "We could not confirm one of the measurements this check depends on, " +
  "so it is shown as a warning rather than a blocker. Please verify against " +
  "the manufacturer's specifications.";

/**
 * PRD §10.1: a rule may not emit BLOCKER severity when any field it reads is
 * below VERIFIED. A false blocker destroys trust in every other verdict, so
 * the engine errs toward warning.
 */
function isFullyVerified(build: Build, rule: Rule): boolean {
  return rule.reads.every((ref) => confidenceOf(build, ref) === "VERIFIED");
}

/** A rule runs only if its categories are present, and — for completeness
 *  checks — only once the build is actually complete (A3). */
function applies(build: Build, rule: Rule): boolean {
  if (!hasRequired(build, rule.requires)) return false;
  if (rule.phase === "on_complete" && !hasRequired(build, COMPLETE_BUILD_CATEGORIES)) {
    return false;
  }
  return true;
}

/**
 * Evaluates every applicable rule. Pure: same build in, same findings out.
 *
 * Suppression (A2). When a rule declares `supersededBy`, its finding is
 * dropped if any named rule also fired — so one physical fault produces one
 * finding, not two.
 *
 * The subtlety that makes this correct: a caller may pass a SUBSET of rules,
 * and every rule test does. If a superseding rule is absent from that subset,
 * the runner still evaluates it — for suppression only, never emitting it.
 * Without this, suppression silently does nothing under subset evaluation,
 * which is exactly the shape every test uses and exactly why the previous
 * in-predicate approach hid the bug.
 */
export function evaluate(build: Build, rules: Rule[] = ALL_RULES): Finding[] {
  const requested = new Set(rules.map((r) => r.id));

  // Pull in any supersessor not already requested.
  const needed = new Set(rules.flatMap((r) => r.supersededBy ?? []));
  const suppressionOnly = ALL_RULES.filter(
    (r) => needed.has(r.id) && !requested.has(r.id),
  );

  const fired = new Set<string>();
  const byId = new Map<string, Rule>();
  const findings: Finding[] = [];

  for (const rule of [...rules, ...suppressionOnly]) {
    byId.set(rule.id, rule);
    if (!applies(build, rule)) continue;

    const result = rule.evaluate(build);
    if (result === null) continue;

    fired.add(rule.id);
    if (!requested.has(rule.id)) continue; // evaluated purely to suppress

    const downgraded = rule.severity === "BLOCKER" && !isFullyVerified(build, rule);

    findings.push({
      ruleId: rule.id,
      severity: downgraded ? "WARNING" : rule.severity,
      title: result.title,
      detail: downgraded ? `${result.detail} ${UNVERIFIED_NOTE}` : result.detail,
      parts: result.parts,
      fixes: result.fixes ?? [],
      ...(downgraded ? { downgradedFrom: "BLOCKER" as const } : {}),
    });
  }

  return findings
    .filter((f) => !(byId.get(f.ruleId)?.supersededBy ?? []).some((id) => fired.has(id)))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        a.ruleId.localeCompare(b.ruleId),
    );
}

/**
 * Evaluates a single rule. Use this in rule tests instead of
 * `evaluate(build, [rule])` — it documents that suppression and phase
 * handling are still in force (A4).
 */
export function evaluateRule(build: Build, rule: Rule): Finding[] {
  return evaluate(build, [rule]);
}
```

The secondary sort on `ruleId` is what makes the determinism test meaningful — without it, equal-severity findings would come back in registry order, and reordering the registry would silently break the golden corpus.

- [x] **Step 4: Create the empty registry**

`packages/engine/src/rules/index.ts`:
```ts
import type { Rule } from "../types.js";

/** Every compatibility rule. Populated by Tasks 5–9. */
export const ALL_RULES: Rule[] = [];
```

- [x] **Step 5: Run the test**

```bash
pnpm vitest run packages/engine/src/runner.test.ts
```
Expected: PASS, 8 tests.

- [x] **Step 6: Export the public API**

`packages/engine/src/index.ts` (replacing the P1 placeholder):
```ts
export * from "./build.js";
export * from "./power.js";
export * from "./runner.js";
export * from "./rules/index.js";
export * from "./testing/fixtures.js";
export * from "./types.js";
```

`./power.js` does not exist until Task 4; add that line then. Export the rest now.

- [x] **Step 7: Add the clean-baseline test**

`packages/engine/src/baseline.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluate } from "./runner.js";
import { aBuild } from "./testing/fixtures.js";

describe("fixture baseline", () => {
  it("produces no findings for the default build", () => {
    expect(evaluate(aBuild())).toEqual([]);
  });
});
```

Run it now (it passes trivially against an empty registry) and keep it green through every subsequent task. The moment a new rule fires on `aBuild()`, either the rule or the fixture is wrong, and this catches it immediately rather than at Task 10.

- [x] **Step 8: Commit**

```bash
git add packages/engine/src
git commit -m "feat(engine): add rule runner with confidence gating"
```

---

## Task 4: Power estimation model

**Files:**
- Create: `packages/engine/src/power.ts`
- Test: `packages/engine/src/power.test.ts`

**Interfaces:**
- Consumes: `Build`, `m2DriveCount`, `sataDeviceCount`
- Produces:
  - `estimateLoad(build): PowerEstimate` where `PowerEstimate = { loadW, recommendedPsuW, breakdown }`
  - `fanCount(build): number`
  - `STANDARD_WATTAGES: readonly number[]`

Implements PRD §10.3 exactly. Consumed by the power rules in Task 7 and rendered as the live wattage meter in P7 (PRD §15.4), so the `breakdown` is part of the contract, not a debugging aid — the meter shows where the watts go.

- [x] **Step 1: Write the failing test**

`packages/engine/src/power.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { estimateLoad, fanCount } from "./power.js";
import { aBuild, aCase, aCooler, aCpu, aGpu, aMemory, aStorage } from "./testing/fixtures.js";

describe("estimateLoad", () => {
  it("sums the PRD §10.3 model for the default build", () => {
    // cpu 88 + gpu 320 + memory 2×3 + nvme 1×8 + sata 0 + fans 5×2
    // + pump 0 (air cooler) + motherboard 40 (B850) + overhead 15 = 487
    const estimate = estimateLoad(aBuild());
    expect(estimate.loadW).toBe(487);
  });

  it("reports a breakdown that sums to the total", () => {
    const { loadW, breakdown } = estimateLoad(aBuild());
    const sum = Object.values(breakdown).reduce((a, b) => a + b, 0);
    expect(sum).toBe(loadW);
  });

  it("uses CPU package power, not TDP", () => {
    const withHigherPpt = estimateLoad(aBuild({ cpu: aCpu({ tdpW: 65, pptW: 200 }) }));
    expect(withHigherPpt.breakdown.cpu).toBe(200);
  });

  it("adds pump draw for an AIO cooler", () => {
    const aio = aCooler({ type: "aio", radiatorSizeMm: 360, heightMm: 0, fanCount: 3 });
    expect(estimateLoad(aBuild({ cooler: aio })).breakdown.pump).toBe(10);
  });

  it("scales motherboard base draw by chipset tier", () => {
    expect(estimateLoad(aBuild()).breakdown.motherboard).toBe(40);
  });

  it("handles a partial build without a GPU or CPU", () => {
    const estimate = estimateLoad({ memory: [], storage: [] });
    expect(estimate.loadW).toBeGreaterThan(0);
    expect(estimate.breakdown.cpu).toBe(0);
    expect(estimate.breakdown.gpu).toBe(0);
  });

  it("recommends 1.4x load, rounded up to a standard wattage", () => {
    // 487 × 1.4 = 681.8 → next standard above the GPU's own 750 floor is 750
    expect(estimateLoad(aBuild()).recommendedPsuW).toBe(750);
  });

  it("respects the GPU's own recommendation as a floor", () => {
    const thirsty = aGpu({ tbpW: 100, recommendedPsuW: 1000 });
    expect(estimateLoad(aBuild({ gpu: thirsty })).recommendedPsuW).toBe(1000);
  });

  it("never caps a recommendation below what the build needs (A14)", () => {
    const extreme = aGpu({ tbpW: 2000, recommendedPsuW: 0 });
    const { loadW, recommendedPsuW } = estimateLoad(aBuild({ gpu: extreme }));
    expect(recommendedPsuW).toBeGreaterThanOrEqual(loadW);
    expect(recommendedPsuW).toBeGreaterThan(1600);
  });
});

describe("fanCount", () => {
  it("counts case fans plus cooler fans", () => {
    const build = aBuild({ case: aCase({ includedFans: 3 }), cooler: aCooler({ fanCount: 2 }) });
    expect(fanCount(build)).toBe(5);
  });
});

describe("counting inputs", () => {
  it("counts each memory module, not each kit", () => {
    const build = aBuild({ memory: [aMemory({ moduleCount: 4 })] });
    expect(estimateLoad(build).breakdown.memory).toBe(12);
  });

  it("charges SATA drives 5W and NVMe drives 8W", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(estimateLoad(build).breakdown.storage).toBe(13);
  });
});
```

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/power.test.ts
```
Expected: FAIL — `Failed to resolve import "./power.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/power.ts`:
```ts
import { m2DriveCount, sataDeviceCount } from "./build.js";
import type { Build } from "./types.js";

export interface PowerEstimate {
  /** Estimated sustained system draw under full load, in watts. */
  loadW: number;
  /** Smallest standard PSU that satisfies both the 1.4x rule and the GPU's floor. */
  recommendedPsuW: number;
  /** Per-component contribution. Rendered as the live wattage meter (PRD §15.4). */
  breakdown: Record<string, number>;
}

export const STANDARD_WATTAGES: readonly number[] = [
  450, 500, 550, 600, 650, 700, 750, 850, 1000, 1200, 1300, 1600,
];

const HIGH_END_CHIPSETS = ["X870", "X670", "X570", "Z890", "Z790", "Z690", "TRX"];
const ENTRY_CHIPSETS = ["A620", "A520", "H610", "H510", "B550"];

/** PRD §10.3: 30–50W by chipset tier. */
function motherboardBaseW(build: Build): number {
  const chipset = build.motherboard?.specs.chipset;
  if (chipset === undefined) return 0;
  if (HIGH_END_CHIPSETS.some((c) => chipset.startsWith(c))) return 50;
  if (ENTRY_CHIPSETS.some((c) => chipset.startsWith(c))) return 30;
  return 40;
}

/** Every fan drawing power: case fans plus whatever ships on the cooler. */
export function fanCount(build: Build): number {
  return (build.case?.specs.includedFans ?? 0) + (build.cooler?.specs.fanCount ?? 0);
}

/**
 * Smallest standard wattage at or above `required`.
 *
 * A14: this previously fell back to the largest standard size, so a build
 * needing 2000W was told 1600W — an unsafe number presented as a
 * recommendation. Beyond the standard range it now rounds up to the next
 * 100W instead of capping. A recommendation that cannot be met should be
 * visibly out of range, not quietly wrong.
 */
function nextStandardWattage(required: number): number {
  return STANDARD_WATTAGES.find((w) => w >= required) ?? Math.ceil(required / 100) * 100;
}

/**
 * Estimates system power draw. Pure and total — a partial build yields a
 * partial estimate rather than throwing, because the builder calls this on
 * every mutation including the very first one (PRD §9.2 R1).
 */
export function estimateLoad(build: Build): PowerEstimate {
  const moduleCount = build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);

  const breakdown: Record<string, number> = {
    cpu: build.cpu?.specs.pptW ?? 0,
    gpu: build.gpu?.specs.tbpW ?? 0,
    memory: moduleCount * 3,
    storage: m2DriveCount(build) * 8 + sataDeviceCount(build) * 5,
    fans: fanCount(build) * 2,
    pump: build.cooler?.specs.type === "aio" ? 10 : 0,
    motherboard: motherboardBaseW(build),
    overhead: 15,
  };

  const loadW = Object.values(breakdown).reduce((a, b) => a + b, 0);

  const recommendedPsuW = nextStandardWattage(
    Math.max(build.gpu?.specs.recommendedPsuW ?? 0, Math.ceil(loadW * 1.4)),
  );

  return { loadW, recommendedPsuW, breakdown };
}
```

Note the `overhead: 15` is charged even on an empty build. That is intentional and matches PRD §10.3 — USB peripherals and headroom draw power regardless of what's selected — and the "partial build" test pins it so a later refactor can't quietly drop it.

> **Corrections, found while implementing.**
>
> 1. **"Expected: PASS, 12 tests" is wrong** — the file as written has 12 `it`
>    blocks, and the implemented version has **15**, having added: an air cooler
>    charging zero pump draw, `fanCount` on an empty build, and a purity check
>    that evaluating twice yields an identical estimate.
> 2. **The chipset-tier test asserted only the middle tier.** `expect(…
>    breakdown.motherboard).toBe(40)` on the default B850 board passes even if
>    both `HIGH_END_CHIPSETS` and `ENTRY_CHIPSETS` are deleted, because 40 is the
>    fallback. It now pins all three tiers — `X870E` → 50, `B850` → 40,
>    `A620` → 30 — which is the behaviour the test's own name claims.
>
> **⚠ Carry this into Task 7.** `estimateLoad` transitively reads **eight
> fields across six categories**: `cpu.pptW`, `gpu.tbpW`, `gpu.recommendedPsuW`,
> `memory.moduleCount`, `storage.formFactor`, `storage.interface`,
> `case.includedFans`, `cooler.fanCount`, `cooler.type` and
> `motherboard.chipset`. Any power rule that calls it **must declare every one
> of those in its `reads`**, not just the obvious `psu.wattage`.
>
> AGENTS.md §4 invariant 4 makes an undeclared read the highest-severity bug
> class in this engine precisely because it fails silently: the rule keeps
> emitting BLOCKER on data the gate never checked, and nothing looks wrong. A
> transitive read set behind a helper call is the easiest possible way to
> introduce one, and this plan has five rules in Task 7 that call this helper.

- [x] **Step 4: Run the test**

```bash
pnpm vitest run packages/engine/src/power.test.ts
```
Expected: PASS, 12 tests.

- [x] **Step 5: Add power to the public API**

Add to `packages/engine/src/index.ts`:
```ts
export * from "./power.js";
```

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/power.ts packages/engine/src/power.test.ts packages/engine/src/index.ts
git commit -m "feat(engine): add system power estimation model"
```

---

## Task 5: Platform rules

**Files:**
- Create: `packages/engine/src/rules/platform.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/platform.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, fixtures
- Produces: `PLATFORM_RULES: Rule[]` — 6 rules: `SOCKET_CPU_MB`, `COOLER_SOCKET_SUPPORT`, `MEM_TYPE_MATCH`, `MEM_SLOT_COUNT`, `MEM_CAPACITY_MAX`, `GRAPHICS_PRESENT`
- **Do not implement `MEM_CHANNEL_CONFIG`.** It was deleted in revision 2 (A5) because it is wrong — three DIMMs on a dual-channel CPU work fine. The performance note lives in Task 9 as `MEM_ASYMMETRIC_POPULATION` (INFO).

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/platform.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import {
  aBuild, aCooler, aCpu, aMemory, aMotherboard,
} from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { PLATFORM_RULES } from "./platform.js";

function byId(id: string): Rule {
  const rule = PLATFORM_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // SOCKET_CPU_MB
  { rule: "SOCKET_CPU_MB", name: "matching sockets", build: aBuild(), fires: false },
  { rule: "SOCKET_CPU_MB", name: "mismatched sockets",
    build: aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) }), fires: true },

  // COOLER_SOCKET_SUPPORT
  { rule: "COOLER_SOCKET_SUPPORT", name: "cooler supports socket", build: aBuild(), fires: false },
  { rule: "COOLER_SOCKET_SUPPORT", name: "cooler lacks socket",
    build: aBuild({ cooler: aCooler({ socketSupport: ["LGA1700"] }) }), fires: true },

  // MEM_TYPE_MATCH
  { rule: "MEM_TYPE_MATCH", name: "DDR5 throughout", build: aBuild(), fires: false },
  { rule: "MEM_TYPE_MATCH", name: "DDR4 kit on a DDR5 board",
    build: aBuild({ memory: [aMemory({ type: "DDR4" })] }), fires: true },
  { rule: "MEM_TYPE_MATCH", name: "board and CPU disagree",
    build: aBuild({ cpu: aCpu({ memoryTypes: ["DDR4"] }) }), fires: true },
  { rule: "MEM_TYPE_MATCH", name: "second kit is the mismatched one",
    build: aBuild({ memory: [aMemory(), aMemory({ type: "DDR4" })] }), fires: true },

  // MEM_SLOT_COUNT — boundary
  { rule: "MEM_SLOT_COUNT", name: "exactly fills the slots",
    build: aBuild({ memory: [aMemory({ moduleCount: 4 })] }), fires: false },
  { rule: "MEM_SLOT_COUNT", name: "one module too many",
    build: aBuild({ memory: [aMemory({ moduleCount: 4 }), aMemory({ moduleCount: 1 })] }), fires: true },

  // MEM_CAPACITY_MAX — boundary
  { rule: "MEM_CAPACITY_MAX", name: "exactly at the maximum",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 48 })],
      motherboard: aMotherboard({ maxMemoryGb: 192 }),
    }), fires: false },
  { rule: "MEM_CAPACITY_MAX", name: "one module over the CPU maximum",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 64 })],
      cpu: aCpu({ maxMemoryGb: 192 }),
    }), fires: true },

  // GRAPHICS_PRESENT
  { rule: "GRAPHICS_PRESENT", name: "discrete GPU present", build: aBuild(), fires: false },
  { rule: "GRAPHICS_PRESENT", name: "no GPU but CPU has integrated graphics",
    build: aBuild({ gpu: undefined }), fires: false },
  { rule: "GRAPHICS_PRESENT", name: "no GPU and no integrated graphics",
    build: aBuild({ gpu: undefined, cpu: aCpu({ integratedGraphics: null }) }), fires: true },
  { rule: "GRAPHICS_PRESENT", name: "iGPU present but board has no video outputs",
    build: aBuild({ gpu: undefined, motherboard: aMotherboard({ displayOutputs: [] }) }), fires: true },
  { rule: "GRAPHICS_PRESENT", name: "silent on a partial build — CPU and board only",
    build: { cpu: aCpu({ integratedGraphics: null }), motherboard: aMotherboard(), memory: [], storage: [] },
    fires: false },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("platform rule quality", () => {
  it("declares every rule as BLOCKER", () => {
    expect(PLATFORM_RULES.every((r) => r.severity === "BLOCKER")).toBe(true);
  });

  it("puts exact values in the detail", () => {
    const build = aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) });
    const [finding] = evaluateRule(build, byId("SOCKET_CPU_MB")]);
    expect(finding?.detail).toContain("AM5");
    expect(finding?.detail).toContain("LGA1851");
  });

  it("offers at least one fix per finding", () => {
    for (const { rule, build, fires } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule)]);
      expect(finding?.fixes.length, `${rule} has no fix`).toBeGreaterThan(0);
    }
  });

  it("declares reads for every field its predicate touches", () => {
    expect(byId("MEM_CAPACITY_MAX").reads.map((r) => `${r.category}.${r.field}`).sort()).toEqual([
      "cpu.maxMemoryGb", "memory.moduleCapacityGb", "memory.moduleCount", "motherboard.maxMemoryGb",
    ]);
  });
});
```

The last test looks pedantic and is the one that prevents a silent correctness bug. A rule that reads `cpu.maxMemoryGb` without declaring it will happily emit BLOCKER on unverified data, defeating the gating in Task 3 — and nothing else would catch it.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/platform.test.ts
```
Expected: FAIL — `Failed to resolve import "./platform.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/platform.ts`:
```ts
import type { Build, Rule } from "../types.js";

function totalModules(build: Build): number {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);
}

function totalMemoryGb(build: Build): number {
  return build.memory.reduce((n, kit) => n + kit.specs.moduleCount * kit.specs.moduleCapacityGb, 0);
}

const SOCKET_CPU_MB: Rule = {
  id: "SOCKET_CPU_MB",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "motherboard", field: "socket" },
  ],
  evaluate: (build) => {
    const cpu = build.cpu!;
    const mb = build.motherboard!;
    if (cpu.specs.socket === mb.specs.socket) return null;
    return {
      title: "This processor doesn't fit this motherboard",
      detail:
        `The ${cpu.name} uses an ${cpu.specs.socket} socket, but the ${mb.name} ` +
        `has an ${mb.specs.socket} socket. Processors only fit their own socket.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        {
          kind: "swap", category: "motherboard",
          description: `Choose a motherboard with an ${cpu.specs.socket} socket`,
          constraints: { socket: { oneOf: [cpu.specs.socket] } },
        },
        {
          kind: "swap", category: "cpu",
          description: `Choose a processor with an ${mb.specs.socket} socket`,
          constraints: { socket: { oneOf: [mb.specs.socket] } },
        },
      ],
    };
  },
};

const COOLER_SOCKET_SUPPORT: Rule = {
  id: "COOLER_SOCKET_SUPPORT",
  severity: "BLOCKER",
  requires: ["cpu", "cooler"],
  reads: [
    { category: "cpu", field: "socket" },
    { category: "cooler", field: "socketSupport" },
  ],
  evaluate: (build) => {
    const cpu = build.cpu!;
    const cooler = build.cooler!;
    if (cooler.specs.socketSupport.includes(cpu.specs.socket)) return null;
    return {
      title: "This cooler doesn't fit your processor",
      detail:
        `The ${cooler.name} mounts on ${cooler.specs.socketSupport.join(", ")}, ` +
        `but your processor uses ${cpu.specs.socket}.`,
      parts: [cpu.partId, cooler.partId],
      fixes: [{
        kind: "swap", category: "cooler",
        description: `Choose a cooler that supports ${cpu.specs.socket}`,
        constraints: { socketSupport: { oneOf: [cpu.specs.socket] } },
      }],
    };
  },
};

const MEM_TYPE_MATCH: Rule = {
  id: "MEM_TYPE_MATCH",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "type" },
    { category: "motherboard", field: "memoryType" },
    { category: "cpu", field: "memoryTypes" },
  ],
  // A6: checks EVERY kit. Reading memory[0] ignored a second mismatched kit.
  evaluate: (build) => {
    const mb = build.motherboard!;
    const cpu = build.cpu!;
    const kit = build.memory.find(
      (k) => k.specs.type !== mb.specs.memoryType || !cpu.specs.memoryTypes.includes(k.specs.type),
    );
    if (kit === undefined) return null;
    const boardOk = kit.specs.type === mb.specs.memoryType;
    const supported = boardOk ? cpu.specs.memoryTypes.join(" or ") : mb.specs.memoryType;
    return {
      title: "This memory won't work with the rest of your build",
      detail:
        `You've chosen ${kit.specs.type} memory, but ${boardOk ? "your processor" : "your motherboard"} ` +
        `needs ${supported}. Memory generations are not interchangeable.`,
      parts: [kit.partId, boardOk ? cpu.partId : mb.partId],
      fixes: [{
        kind: "swap", category: "memory",
        description: `Choose ${supported} memory`,
        constraints: { type: { oneOf: boardOk ? cpu.specs.memoryTypes : [mb.specs.memoryType] } },
      }],
    };
  },
};

const MEM_SLOT_COUNT: Rule = {
  id: "MEM_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["memory", "motherboard"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "motherboard", field: "memorySlots" },
  ],
  evaluate: (build) => {
    const modules = totalModules(build);
    const mb = build.motherboard!;
    if (modules <= mb.specs.memorySlots) return null;
    return {
      title: "You have more memory sticks than slots",
      detail:
        `Your build has ${modules} memory sticks, but the ${mb.name} has ` +
        `${mb.specs.memorySlots} slots — ${modules - mb.specs.memorySlots} won't fit.`,
      parts: [mb.partId, ...build.memory.map((m) => m.partId)],
      fixes: [{
        kind: "swap", category: "memory",
        description: `Choose a kit with ${mb.specs.memorySlots} sticks or fewer`,
        constraints: { moduleCount: { lte: mb.specs.memorySlots } },
      }],
    };
  },
};

const MEM_CAPACITY_MAX: Rule = {
  id: "MEM_CAPACITY_MAX",
  severity: "BLOCKER",
  requires: ["memory", "motherboard", "cpu"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "memory", field: "moduleCapacityGb" },
    { category: "motherboard", field: "maxMemoryGb" },
    { category: "cpu", field: "maxMemoryGb" },
  ],
  evaluate: (build) => {
    const total = totalMemoryGb(build);
    const mb = build.motherboard!;
    const cpu = build.cpu!;
    const limit = Math.min(mb.specs.maxMemoryGb, cpu.specs.maxMemoryGb);
    if (total <= limit) return null;
    const limiter = mb.specs.maxMemoryGb <= cpu.specs.maxMemoryGb ? mb : cpu;
    return {
      title: "That's more memory than your system can use",
      detail:
        `Your build has ${total}GB of memory, but the ${limiter.name} supports ` +
        `at most ${limit}GB. The extra ${total - limit}GB would not be usable.`,
      parts: [limiter.partId, ...build.memory.map((m) => m.partId)],
      fixes: [{
        kind: "swap", category: "memory",
        description: `Choose a kit totalling ${limit}GB or less`,
      }],
    };
  },
};

// A7: this is a completeness check, not a compatibility check. It ran on a
// CPU-only build and shouted at a user who had selected one part. It also
// now verifies the board actually exposes a display output, which absorbs
// the IGPU_DISPLAY_PATH gap: an iGPU is useless if there is nowhere to plug
// a monitor in.
const GRAPHICS_PRESENT: Rule = {
  id: "GRAPHICS_PRESENT",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  phase: "on_complete",
  reads: [
    { category: "cpu", field: "integratedGraphics" },
    { category: "motherboard", field: "displayOutputs" },
  ],
  evaluate: (build) => {
    if (build.gpu !== undefined) return null;
    const cpu = build.cpu!;
    const mb = build.motherboard!;

    if (cpu.specs.integratedGraphics === null) {
      return {
        title: "This build has no way to display an image",
        detail:
          `The ${cpu.name} has no built-in graphics, so you need a separate ` +
          `graphics card to connect a monitor.`,
        parts: [cpu.partId],
        fixes: [
          { kind: "add", category: "gpu", description: "Add a graphics card" },
          { kind: "swap", category: "cpu", description: "Choose a processor with built-in graphics" },
        ],
      };
    }

    if (mb.specs.displayOutputs.length === 0) {
      return {
        title: "There is nowhere to plug a monitor in",
        detail:
          `The ${cpu.name} has built-in graphics, but the ${mb.name} has no video ` +
          `outputs on its back panel, so that built-in graphics cannot be used.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          { kind: "add", category: "gpu", description: "Add a graphics card" },
          { kind: "swap", category: "motherboard", description: "Choose a board with video outputs" },
        ],
      };
    }

    return null;
  },
};

export const PLATFORM_RULES: Rule[] = [
  SOCKET_CPU_MB, COOLER_SOCKET_SUPPORT, MEM_TYPE_MATCH,
  MEM_SLOT_COUNT, MEM_CAPACITY_MAX, GRAPHICS_PRESENT,
];

// MEM_CHANNEL_CONFIG deliberately absent (A5). Three DIMMs on a dual-channel
// CPU work — they run in asymmetric/flex mode. Blocking that build was a
// false blocker, which PRD §6 principle 2 calls the worst failure this
// engine has. The performance note lives in Task 9 as MEM_ASYMMETRIC_POPULATION.
```

Read the `detail` strings as product copy, not as log messages. "This processor doesn't fit this motherboard" is aimed squarely at First Build Fiona from PRD §5.1; the socket names live in the sentence that follows. The non-null assertions are safe because `requires` gates every rule before `evaluate` runs.

> **Corrections, found while implementing.** The third one applies to every
> remaining task in this plan, not just this one.
>
> 1. **Two syntax errors in the test snippet.** `evaluateRule(build, byId("SOCKET_CPU_MB")])`
>    and `evaluateRule(build, byId(rule)])` both carry a stray `]`. Neither parses.
> 2. **`constraints.oneOf` needs a mutable copy.** `oneOf: cpu.specs.memoryTypes`
>    fails to typecheck — the schema infers `readonly ("DDR4" | "DDR5")[]` from
>    the `as const` values array, and `Fix["constraints"]` declares `oneOf?: string[]`.
>    Spread it: `[...cpu.specs.memoryTypes]`.
> 3. **⚠ `build.cpu!` does not lint, anywhere.** Biome's recommended set enables
>    `lint/style/noNonNullAssertion`, and this plan uses that spelling in every
>    predicate it writes — Tasks 5 through 11. Confirmed by running it:
>    `× Forbidden non-null assertion` on both assertions in `SOCKET_CPU_MB`
>    before the rest of the file was written.
>
>    **The pattern that replaces it**, used by every rule from here on:
>
>    ```ts
>    evaluate: (build) => {
>      const { cpu, motherboard: mb } = build;
>      if (!cpu || !mb) return null;
>      // …
>    }
>    ```
>
>    The guard is unreachable — `requires` already gated it — but it costs two
>    lines, states the precondition where a reader needs it, and degrades to
>    "no finding" rather than a thrown `TypeError` if a future caller ever
>    invokes a predicate directly. Prefer it to relaxing the lint rule: a
>    silently-absent slot in a rules engine should not produce a crash on the
>    builder route.
> 4. **"Expected: PASS" understates the count.** 31 tests, not the 17 `it` blocks
>    the snippet implies, having added: a registry-completeness check, an
>    explicit assertion that `MEM_CHANNEL_CONFIG` is absent (A5 is a decision
>    worth a regression test, not just a comment), a parts-named check, and the
>    two below.
> 5. **The `reads` assertion covered one rule.** AGENTS.md §4 requires it on
>    *every* rule — a per-rule invariant checked on a single rule is not
>    checked. All six are pinned, plus a test asserting the expectation table
>    itself covers every registered rule, so adding a seventh rule without
>    declaring its reads fails rather than passing unnoticed.
>
>    Declarations are also only worth what the runner does with them, so one
>    test closes the loop end to end: unverify `motherboard.socket`, and
>    `SOCKET_CPU_MB` must come back `WARNING` with `downgradedFrom: "BLOCKER"`.
>    The runner tests prove gating works on synthetic rules; this proves it on a
>    real one whose `reads` were written by hand.

- [x] **Step 4: Register the rules**

`packages/engine/src/rules/index.ts`:
```ts
import type { Rule } from "../types.js";
import { PLATFORM_RULES } from "./platform.js";

/** Every compatibility rule. Extended by Tasks 6–9. */
export const ALL_RULES: Rule[] = [...PLATFORM_RULES];
```

- [x] **Step 5: Run the tests**

```bash
pnpm vitest run packages/engine/src
```
Expected: PASS. The baseline test from Task 3 must still report zero findings for `aBuild()` — if it doesn't, a rule is wrong, not the fixture.

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/rules
git commit -m "feat(engine): add platform compatibility rules"
```

---

## Task 6: Physical clearance rules

**Files:**
- Create: `packages/engine/src/rules/clearance.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/clearance.test.ts`

**Prerequisite:** apply the `maxMotherboardWidthMm` amendment to P1 described at the top of this plan. `MB_DIMENSIONS_CASE` cannot be written without it.

**Interfaces:**
- Consumes: `Rule`, `Build`, fixtures
- Produces: `CLEARANCE_RULES: Rule[]` — 9 BLOCKER (`FORM_FACTOR_MB_CASE`, `MB_DIMENSIONS_CASE`, `CLEARANCE_GPU_LENGTH`, `CLEARANCE_GPU_SLOTS`, `CLEARANCE_COOLER_HEIGHT`, `RADIATOR_MOUNT_SUPPORT`, `RADIATOR_THICKNESS`, `CLEARANCE_PSU_LENGTH`, `PSU_FORM_FACTOR`) and 2 WARNING (`GPU_LENGTH_WITH_FANS`, `MEM_MODULE_HEIGHT`)
- **Do not implement `CASE_EXPANSION_SLOTS`.** Deleted in revision 2 (A9) — with the GPU as the only expansion card in the MVP catalogue it duplicated `CLEARANCE_GPU_SLOTS`, producing two findings for one fault.
- `MEM_MODULE_HEIGHT` is a **WARNING**, not a BLOCKER (A8).

This is the task that justifies the product. PRD §2.1 identifies physical clearance as the failure class existing tools miss, and these twelve rules are the concrete answer. **Every measurement rule needs an exact-fit boundary test** — a 170mm cooler in a 170mm case must pass and 171mm must fail. Off-by-one here produces false blockers, which PRD §6 principle 2 treats as worse than missed warnings.

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/clearance.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import {
  aBuild, aCase, aCooler, aGpu, aMemory, aMotherboard, aPsu,
} from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { CLEARANCE_RULES } from "./clearance.js";

function byId(id: string): Rule {
  const rule = CLEARANCE_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // FORM_FACTOR_MB_CASE
  { rule: "FORM_FACTOR_MB_CASE", name: "ATX board in an ATX case", build: aBuild(), fires: false },
  { rule: "FORM_FACTOR_MB_CASE", name: "E-ATX board in an ATX case",
    build: aBuild({ motherboard: aMotherboard({ formFactor: "E-ATX" }) }), fires: true },

  // MB_DIMENSIONS_CASE — boundary
  { rule: "MB_DIMENSIONS_CASE", name: "exactly the maximum width", build: aBuild(), fires: false },
  { rule: "MB_DIMENSIONS_CASE", name: "1mm too wide",
    build: aBuild({ motherboard: aMotherboard({ dimensionsMm: { width: 245, depth: 305 } }) }), fires: true },

  // CLEARANCE_GPU_LENGTH — boundary
  { rule: "CLEARANCE_GPU_LENGTH", name: "exact fit",
    build: aBuild({ gpu: aGpu({ lengthMm: 360 }) }), fires: false },
  { rule: "CLEARANCE_GPU_LENGTH", name: "1mm too long",
    build: aBuild({ gpu: aGpu({ lengthMm: 361 }) }), fires: true },

  // GPU_LENGTH_WITH_FANS — the band between the two case limits
  { rule: "GPU_LENGTH_WITH_FANS", name: "fits even with front fans",
    build: aBuild({ gpu: aGpu({ lengthMm: 330 }) }), fires: false },
  { rule: "GPU_LENGTH_WITH_FANS", name: "fits only without front fans",
    build: aBuild({ gpu: aGpu({ lengthMm: 340 }) }), fires: true },
  { rule: "GPU_LENGTH_WITH_FANS", name: "silent when it doesn't fit at all",
    build: aBuild({ gpu: aGpu({ lengthMm: 400 }) }), fires: false },

  // CLEARANCE_GPU_SLOTS — boundary
  { rule: "CLEARANCE_GPU_SLOTS", name: "exact slot fit",
    build: aBuild({ gpu: aGpu({ slotWidth: 4 }) }), fires: false },
  { rule: "CLEARANCE_GPU_SLOTS", name: "one slot too thick",
    build: aBuild({ gpu: aGpu({ slotWidth: 5 }) }), fires: true },

  // CLEARANCE_COOLER_HEIGHT — boundary
  { rule: "CLEARANCE_COOLER_HEIGHT", name: "exact fit",
    build: aBuild({ cooler: aCooler({ heightMm: 170 }) }), fires: false },
  { rule: "CLEARANCE_COOLER_HEIGHT", name: "1mm too tall",
    build: aBuild({ cooler: aCooler({ heightMm: 171 }) }), fires: true },
  { rule: "CLEARANCE_COOLER_HEIGHT", name: "ignores AIO coolers",
    build: aBuild({ cooler: aCooler({ type: "aio", heightMm: 400, radiatorSizeMm: 360 }) }), fires: false },

  // RADIATOR_MOUNT_SUPPORT
  { rule: "RADIATOR_MOUNT_SUPPORT", name: "360mm radiator in a case that mounts one",
    build: aBuild({ cooler: aCooler({ type: "aio", radiatorSizeMm: 360, radiatorThicknessMm: 27 }) }),
    fires: false },
  { rule: "RADIATOR_MOUNT_SUPPORT", name: "420mm radiator with no compatible mount",
    build: aBuild({ cooler: aCooler({ type: "aio", radiatorSizeMm: 420, radiatorThicknessMm: 27 }) }),
    fires: true },
  { rule: "RADIATOR_MOUNT_SUPPORT", name: "ignores air coolers", build: aBuild(), fires: false },

  // RADIATOR_THICKNESS — boundary: 27 + 25 = 52 fits a 55mm top mount
  { rule: "RADIATOR_THICKNESS", name: "radiator plus fans fit the thickest mount",
    build: aBuild({ cooler: aCooler({ type: "aio", radiatorSizeMm: 360, radiatorThicknessMm: 27, fanThicknessMm: 25 }) }),
    fires: false },
  { rule: "RADIATOR_THICKNESS", name: "radiator plus fans exceed every mount that fits",
    build: aBuild({ cooler: aCooler({ type: "aio", radiatorSizeMm: 360, radiatorThicknessMm: 45, fanThicknessMm: 25 }) }),
    fires: true },

  // CLEARANCE_PSU_LENGTH — boundary
  { rule: "CLEARANCE_PSU_LENGTH", name: "exact fit",
    build: aBuild({ psu: aPsu({ lengthMm: 200 }) }), fires: false },
  { rule: "CLEARANCE_PSU_LENGTH", name: "1mm too long",
    build: aBuild({ psu: aPsu({ lengthMm: 201 }) }), fires: true },

  // PSU_FORM_FACTOR
  { rule: "PSU_FORM_FACTOR", name: "ATX PSU in an ATX case", build: aBuild(), fires: false },
  { rule: "PSU_FORM_FACTOR", name: "SFX PSU in an ATX-only case",
    build: aBuild({ psu: aPsu({ formFactor: "SFX" }) }), fires: true },

  // MEM_MODULE_HEIGHT — boundary: cooler allows 44mm
  { rule: "MEM_MODULE_HEIGHT", name: "exact fit under the cooler",
    build: aBuild({ memory: [aMemory({ heightMm: 44 })] }), fires: false },
  { rule: "MEM_MODULE_HEIGHT", name: "1mm too tall",
    build: aBuild({ memory: [aMemory({ heightMm: 45 })] }), fires: true },
  { rule: "MEM_MODULE_HEIGHT", name: "ignores coolers with no overhang",
    build: aBuild({
      memory: [aMemory({ heightMm: 60 })],
      cooler: aCooler({ ramClearanceHeightLimitMm: null }),
    }), fires: false },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("clearance rule quality", () => {
  it("states both measurements and the shortfall", () => {
    const build = aBuild({ cooler: aCooler({ heightMm: 175 }) });
    const [finding] = evaluateRule(build, byId("CLEARANCE_COOLER_HEIGHT")]);
    expect(finding?.detail).toContain("175mm");
    expect(finding?.detail).toContain("170mm");
    expect(finding?.detail).toContain("5mm");
  });

  it("gives every fix a numeric constraint P7 can query on", () => {
    const build = aBuild({ gpu: aGpu({ lengthMm: 400 }) });
    const [finding] = evaluateRule(build, byId("CLEARANCE_GPU_LENGTH")]);
    expect(finding?.fixes.some((f) => f.constraints?.lengthMm?.lte === 360)).toBe(true);
  });

  it("marks GPU_LENGTH_WITH_FANS as a warning, not a blocker", () => {
    expect(byId("GPU_LENGTH_WITH_FANS").severity).toBe("WARNING");
  });
});
```

Three cases in that table are worth reading closely, because each encodes a decision rather than a measurement. `CLEARANCE_COOLER_HEIGHT` must ignore AIO coolers, whose `heightMm` describes the block, not a tower. `GPU_LENGTH_WITH_FANS` must stay silent when the card doesn't fit at all — otherwise the user gets two findings for one problem, and PRD §9.3 requires one finding per real fault. And `MEM_MODULE_HEIGHT` must ignore coolers that don't overhang the memory slots at all.

> **Corrections, found while implementing.**
>
> **1. ⚠ The test and the implementation contradict each other on `PSU_FORM_FACTOR`,
> and the test would have reinstated a false blocker.** The case table asserts
> that an SFX supply in an ATX-only case **fires**; A10 in the revision list
> above, and the implementation written directly below it, both say it must
> **not** — SFX and SFX-L supplies ship with an ATX adapter bracket and mount in
> any ATX bay.
>
> The implementation is right and the test is wrong. Had the test been taken as
> the specification, the fix would have been to delete the A10 branch, which
> re-creates exactly the false blocker revision 2 removed — on a build that
> assembles fine, for the failure mode PRD §6 principle 2 calls the worst this
> engine has. Corrected to `fires: false`, plus a case for SFX-L, plus the
> genuinely impossible direction (a full-size ATX supply in an SFX-only case)
> which is what the rule actually exists to catch and which the plan never tested.
>
> **2. `radiatorSupport` is a relation array, not an object.** The helper
> `mountsFor` uses `Object.entries(support)` and `mounts.map(([, mount]) => …)`,
> and `RADIATOR_MOUNT_SUPPORT` uses `Object.values(...)`. The schema defines
> `radiatorSupport` as `{ position, sizes, maxThicknessMm }[]`, so all three are
> filters and maps over an array.
>
> **3. `sizes` holds strings, not numbers.** It is a `textArray`, so
> `mount.sizes.includes(sizeMm)` compares `string[]` against a number and never
> matches, and `available.sort((a, b) => a - b)` is arithmetic on strings.
> Compare with `String(sizeMm)` and convert with `.map(Number)` before sorting.
>
> **4. `oneOf` needs a mutable copy** — same `readonly` issue as Task 5, on
> `motherboardSupport` and `psuFormFactorSupport`.
>
> **5. The two stray `]` from Task 5 recur** in the quality tests, at
> `byId("CLEARANCE_COOLER_HEIGHT")]` and `byId("CLEARANCE_GPU_LENGTH")]`.
>
> **6. `build.memory[0]!` is a non-null assertion** — forbidden, as Task 5.
> Destructure `const [first, ...rest] = build.memory` and reduce over `rest`.
>
> **7. Rules whose two fixes constrain *different* fields need an explicit
> return type.** `evaluate: (build) => { … }` infers the fixes array as a union
> in which each branch carries the other's key as `key?: undefined`, and
> `undefined` is not assignable to the index signature on
> `Fix["constraints"]`. It fails on `FORM_FACTOR_MB_CASE`,
> `CLEARANCE_GPU_LENGTH` and `CLEARANCE_COOLER_HEIGHT` — and *only* those three,
> because every other rule's fixes happen to share a constraint key, which is
> why Task 5 never hit it. Annotating `evaluate: (build): RuleResult | null =>`
> restores contextual typing and the union never forms. **Apply this to every
> rule in Tasks 7–11 rather than waiting for it to bite.**
>
> **8. Constraint keys must name the scalar the rule compared.**
> `MB_DIMENSIONS_CASE` emitted `constraints: { dimensionsMm: { lte: limit } }`,
> but `dimensionsMm` is a `json` field holding `{ width, depth }` — a numeric
> `lte` against the enclosing object is not a query P7 can run. It typechecks
> only because `Fix["constraints"]` is a `Record<string, …>`, so nothing catches
> it.
>
> `Fix` is owned by P2.1, so the vocabulary is fixed here rather than deferred:
> **where the compared scalar lives inside a json field, address it with a
> dotted path** — `"dimensionsMm.width"`. Documented on the type and pinned by a
> test asserting the emitted constraint exactly. P7 still owns how a constraint
> is applied; this only guarantees it is given something applyable.
>
> **One thing deliberately left alone**, so a later reader does not mistake it
> for an oversight:
>
> - `RADIATOR_THICKNESS` picks the deepest mount **among those accepting the
>   radiator's size**, which is A12 as far as this rule can go. The case schema
>   also has `cagesBlockFrontRadiator`, so a front mount can be present and
>   unusable — but deciding that requires knowing whether drives are installed,
>   which is composition. **Task 10 owns it**; that is precisely the "independent
>   case maxima do not compose" problem.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/clearance.test.ts
```
Expected: FAIL — `Failed to resolve import "./clearance.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/clearance.ts`:
```ts
import type { Build, Rule } from "../types.js";

/** Case mounts whose size list includes this radiator. */
function mountsFor(build: Build, sizeMm: number) {
  const support = build.case!.specs.radiatorSupport;
  return Object.entries(support).filter(([, mount]) => mount.sizes.includes(sizeMm));
}

function isAio(build: Build): boolean {
  return build.cooler?.specs.type === "aio";
}

const FORM_FACTOR_MB_CASE: Rule = {
  id: "FORM_FACTOR_MB_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "formFactor" },
    { category: "case", field: "motherboardSupport" },
  ],
  evaluate: (build) => {
    const mb = build.motherboard!;
    const pcCase = build.case!;
    if (pcCase.specs.motherboardSupport.includes(mb.specs.formFactor)) return null;
    return {
      title: "This motherboard is the wrong size for this case",
      detail:
        `The ${mb.name} is ${mb.specs.formFactor}, but the ${pcCase.name} only fits ` +
        `${pcCase.specs.motherboardSupport.join(", ")} boards.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        { kind: "swap", category: "motherboard",
          description: `Choose a ${pcCase.specs.motherboardSupport.join(" or ")} motherboard`,
          constraints: { formFactor: { oneOf: pcCase.specs.motherboardSupport } } },
        { kind: "swap", category: "case",
          description: `Choose a case that fits ${mb.specs.formFactor} boards`,
          constraints: { motherboardSupport: { oneOf: [mb.specs.formFactor] } } },
      ],
    };
  },
};

const MB_DIMENSIONS_CASE: Rule = {
  id: "MB_DIMENSIONS_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "dimensionsMm" },
    { category: "case", field: "maxMotherboardWidthMm" },
  ],
  evaluate: (build) => {
    const mb = build.motherboard!;
    const pcCase = build.case!;
    // A16: `width` is the edge along the rear I/O panel; `depth` runs from
    // the rear panel toward the front of the case. Defined once here and in
    // the schema so the comparison cannot silently use the wrong axis.
    const width = mb.specs.dimensionsMm.width;
    const limit = pcCase.specs.maxMotherboardWidthMm;
    if (width <= limit) return null;
    return {
      title: "This motherboard is too wide for this case",
      detail:
        `The ${mb.name} is ${width}mm wide, but the ${pcCase.name} allows ${limit}mm — ` +
        `${width - limit}mm too wide. Boards of the same named size vary in width.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "motherboard",
        description: `Choose a motherboard no wider than ${limit}mm`,
        constraints: { dimensionsMm: { lte: limit } } }],
    };
  },
};

const CLEARANCE_GPU_LENGTH: Rule = {
  id: "CLEARANCE_GPU_LENGTH",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" },
  ],
  evaluate: (build) => {
    const gpu = build.gpu!;
    const pcCase = build.case!;
    const limit = pcCase.specs.maxGpuLengthMm;
    if (gpu.specs.lengthMm <= limit) return null;
    return {
      title: "This graphics card is too long for this case",
      detail:
        `The ${gpu.name} is ${gpu.specs.lengthMm}mm long, but the ${pcCase.name} fits ` +
        `${limit}mm — ${gpu.specs.lengthMm - limit}mm too long.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        { kind: "swap", category: "gpu", description: `Choose a card shorter than ${limit}mm`,
          constraints: { lengthMm: { lte: limit } } },
        { kind: "swap", category: "case", description: `Choose a case fitting ${gpu.specs.lengthMm}mm cards`,
          constraints: { maxGpuLengthMm: { gte: gpu.specs.lengthMm } } },
      ],
    };
  },
};

const GPU_LENGTH_WITH_FANS: Rule = {
  id: "GPU_LENGTH_WITH_FANS",
  severity: "WARNING",
  requires: ["gpu", "case"],
  supersededBy: ["CLEARANCE_GPU_LENGTH"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" },
    { category: "case", field: "maxGpuLengthWithFrontFanMm" },
  ],
  evaluate: (build) => {
    const gpu = build.gpu!;
    const pcCase = build.case!;
    const { maxGpuLengthMm: hard, maxGpuLengthWithFrontFanMm: soft } = pcCase.specs;
    // The "doesn't fit at all" case is owned by CLEARANCE_GPU_LENGTH via
    // supersededBy — not by an early return here, which cannot know whether
    // that rule actually fired (A2).
    if (gpu.specs.lengthMm > hard) return null;
    if (gpu.specs.lengthMm <= soft) return null;
    return {
      title: "This graphics card fits, but not with front fans installed",
      detail:
        `The ${gpu.name} is ${gpu.specs.lengthMm}mm. The ${pcCase.name} fits ${hard}mm with ` +
        `the front empty, but only ${soft}mm once front fans or a radiator are fitted.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "gpu",
        description: `Choose a card shorter than ${soft}mm to keep front cooling`,
        constraints: { lengthMm: { lte: soft } } }],
    };
  },
};

const CLEARANCE_GPU_SLOTS: Rule = {
  id: "CLEARANCE_GPU_SLOTS",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "slotWidth" },
    { category: "case", field: "maxGpuThicknessSlots" },
  ],
  evaluate: (build) => {
    const gpu = build.gpu!;
    const pcCase = build.case!;
    const limit = pcCase.specs.maxGpuThicknessSlots;
    if (gpu.specs.slotWidth <= limit) return null;
    return {
      title: "This graphics card is too thick for this case",
      detail:
        `The ${gpu.name} takes up ${gpu.specs.slotWidth} slots, but the ${pcCase.name} ` +
        `allows ${limit}.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "gpu", description: `Choose a card of ${limit} slots or fewer`,
        constraints: { slotWidth: { lte: limit } } }],
    };
  },
};

const CLEARANCE_COOLER_HEIGHT: Rule = {
  id: "CLEARANCE_COOLER_HEIGHT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "heightMm" },
    { category: "case", field: "maxCoolerHeightMm" },
  ],
  evaluate: (build) => {
    const cooler = build.cooler!;
    // An AIO's height describes the pump block, not a tower — not a clearance risk.
    if (cooler.specs.type !== "air") return null;
    const pcCase = build.case!;
    const limit = pcCase.specs.maxCoolerHeightMm;
    if (cooler.specs.heightMm <= limit) return null;
    return {
      title: "This cooler is too tall for this case",
      detail:
        `The ${cooler.name} is ${cooler.specs.heightMm}mm tall, but the ${pcCase.name} fits ` +
        `${limit}mm — ${cooler.specs.heightMm - limit}mm too tall. The side panel won't close.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        { kind: "swap", category: "cooler", description: `Choose a cooler under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } } },
        { kind: "swap", category: "case", description: `Choose a case fitting ${cooler.specs.heightMm}mm coolers`,
          constraints: { maxCoolerHeightMm: { gte: cooler.specs.heightMm } } },
      ],
    };
  },
};

const RADIATOR_MOUNT_SUPPORT: Rule = {
  id: "RADIATOR_MOUNT_SUPPORT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "case", field: "radiatorSupport" },
  ],
  evaluate: (build) => {
    if (!isAio(build)) return null;
    const cooler = build.cooler!;
    const pcCase = build.case!;
    const size = cooler.specs.radiatorSizeMm;
    if (mountsFor(build, size).length > 0) return null;
    const available = [
      ...new Set(Object.values(pcCase.specs.radiatorSupport).flatMap((m) => m.sizes)),
    ].sort((a, b) => a - b);
    return {
      title: "This cooler's radiator won't mount in this case",
      detail:
        `The ${cooler.name} has a ${size}mm radiator, but the ${pcCase.name} only takes ` +
        `${available.join("mm, ")}mm radiators.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "cooler",
        description: `Choose a cooler with a ${available.join("mm or ")}mm radiator`,
        constraints: { radiatorSizeMm: { oneOf: available.map(String) } } }],
    };
  },
};

const RADIATOR_THICKNESS: Rule = {
  id: "RADIATOR_THICKNESS",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  supersededBy: ["RADIATOR_MOUNT_SUPPORT"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "cooler", field: "radiatorThicknessMm" },
    { category: "cooler", field: "fanThicknessMm" },
    { category: "case", field: "radiatorSupport" },
  ],
  evaluate: (build) => {
    if (!isAio(build)) return null;
    const cooler = build.cooler!;
    const pcCase = build.case!;
    const mounts = mountsFor(build, cooler.specs.radiatorSizeMm);
    // "No mount at all" is owned by RADIATOR_MOUNT_SUPPORT via supersededBy.
    if (mounts.length === 0) return null;
    const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
    const best = Math.max(...mounts.map(([, mount]) => mount.maxThicknessMm));
    if (stack <= best) return null;
    return {
      title: "This radiator is too thick to fit with its fans",
      detail:
        `The ${cooler.name}'s radiator is ${cooler.specs.radiatorThicknessMm}mm plus ` +
        `${cooler.specs.fanThicknessMm}mm of fans, ${stack}mm total. The deepest mount in the ` +
        `${pcCase.name} allows ${best}mm — ${stack - best}mm too thick.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "cooler",
        description: `Choose a cooler whose radiator and fans total under ${best}mm`,
        constraints: { radiatorThicknessMm: { lte: best - cooler.specs.fanThicknessMm } } }],
    };
  },
};

const CLEARANCE_PSU_LENGTH: Rule = {
  id: "CLEARANCE_PSU_LENGTH",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "lengthMm" },
    { category: "case", field: "maxPsuLengthMm" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const pcCase = build.case!;
    const limit = pcCase.specs.maxPsuLengthMm;
    if (psu.specs.lengthMm <= limit) return null;
    return {
      title: "This power supply is too long for this case",
      detail:
        `The ${psu.name} is ${psu.specs.lengthMm}mm long, but the ${pcCase.name} allows ` +
        `${limit}mm — ${psu.specs.lengthMm - limit}mm too long.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "psu", description: `Choose a supply under ${limit}mm long`,
        constraints: { lengthMm: { lte: limit } } }],
    };
  },
};

const PSU_FORM_FACTOR: Rule = {
  id: "PSU_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "formFactor" },
    { category: "case", field: "psuFormFactorSupport" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const pcCase = build.case!;
    const supported = pcCase.specs.psuFormFactorSupport;
    if (supported.includes(psu.specs.formFactor)) return null;
    // A10: SFX and SFX-L supplies ship with an ATX adapter bracket, so they
    // mount in any ATX bay. Only the impossible direction blocks — a
    // full-size ATX supply will not fit an SFX-only case.
    if (supported.includes("ATX") && (psu.specs.formFactor === "SFX" || psu.specs.formFactor === "SFX-L")) {
      return null;
    }
    return {
      title: "This power supply is the wrong shape for this case",
      detail:
        `The ${psu.name} is ${psu.specs.formFactor}, but the ${pcCase.name} takes ` +
        `${supported.join(" or ")} supplies.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [{ kind: "swap", category: "psu", description: `Choose a ${supported.join(" or ")} supply`,
        constraints: { formFactor: { oneOf: supported } } }],
    };
  },
};

// A8: downgraded from BLOCKER. Tower coolers let you raise the fan, trading
// memory clearance against total cooler height, so a strict comparison
// produces false blockers on builds that assemble fine.
const MEM_MODULE_HEIGHT: Rule = {
  id: "MEM_MODULE_HEIGHT",
  severity: "WARNING",
  requires: ["memory", "cooler"],
  reads: [
    { category: "memory", field: "heightMm" },
    { category: "cooler", field: "ramClearanceHeightLimitMm" },
  ],
  evaluate: (build) => {
    const cooler = build.cooler!;
    const limit = cooler.specs.ramClearanceHeightLimitMm;
    // null means the cooler doesn't overhang the memory slots at all.
    if (limit === null) return null;
    const tallest = build.memory.reduce(
      (max, kit) => (kit.specs.heightMm > max.specs.heightMm ? kit : max),
      build.memory[0]!,
    );
    if (tallest.specs.heightMm <= limit) return null;
    return {
      title: "Your memory is too tall to fit under the cooler",
      detail:
        `The ${tallest.name} is ${tallest.specs.heightMm}mm tall, but the ${cooler.name} ` +
        `only clears ${limit}mm over the memory slots — ${tallest.specs.heightMm - limit}mm too tall.`,
      parts: [tallest.partId, cooler.partId],
      fixes: [
        { kind: "swap", category: "memory", description: `Choose memory under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } } },
        { kind: "swap", category: "cooler", description: "Choose a cooler that clears the memory slots" },
      ],
    };
  },
};

// CASE_EXPANSION_SLOTS deliberately absent (A9). With the GPU as the only
// expansion card in the MVP catalogue it re-checked exactly what
// CLEARANCE_GPU_SLOTS already checks, producing two findings for one fault.
// It returns when capture and sound cards become categories.
export const CLEARANCE_RULES: Rule[] = [
  FORM_FACTOR_MB_CASE, MB_DIMENSIONS_CASE, CLEARANCE_GPU_LENGTH, GPU_LENGTH_WITH_FANS,
  CLEARANCE_GPU_SLOTS, CLEARANCE_COOLER_HEIGHT,
  RADIATOR_MOUNT_SUPPORT, RADIATOR_THICKNESS, CLEARANCE_PSU_LENGTH,
  PSU_FORM_FACTOR, MEM_MODULE_HEIGHT,
];
```

Two rules deliberately stay silent when a more specific rule owns the fault: `GPU_LENGTH_WITH_FANS` when the card doesn't fit at all, and `RADIATOR_THICKNESS` when no mount takes the radiator in the first place. Without that, one physical problem generates two findings and the user has to work out that they're the same thing.

- [x] **Step 4: Register the rules**

`packages/engine/src/rules/index.ts`:
```ts
import type { Rule } from "../types.js";
import { CLEARANCE_RULES } from "./clearance.js";
import { PLATFORM_RULES } from "./platform.js";

/** Every compatibility rule. Extended by Tasks 7–9. */
export const ALL_RULES: Rule[] = [...PLATFORM_RULES, ...CLEARANCE_RULES];
```

- [x] **Step 5: Run the tests**

```bash
pnpm vitest run packages/engine/src
```
Expected: PASS, including the Task 3 baseline still reporting zero findings for `aBuild()`.

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/rules
git commit -m "feat(engine): add physical clearance rules"
```

---

## Task 7: Power delivery rules

**Files:**
- Create: `packages/engine/src/rules/power.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/power.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, `estimateLoad` from Task 4
- Produces: `POWER_RULES: Rule[]` — 5 BLOCKER (`PSU_WATTAGE_MIN`, `PSU_EPS_CONNECTORS`, `PSU_PCIE_CONNECTORS`, `PSU_12VHPWR_NATIVE`, `PSU_SATA_CONNECTORS`) and 3 WARNING (`PSU_HEADROOM_LOW`, `PSU_TRANSIENT_RISK`, `PSU_OVERSIZED`)

Connector counting is the half of PSU compatibility that existing tools skip. A 1000W supply with one PCIe cable cannot power a card needing three, and total wattage says nothing about it.

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/power.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import { aBuild, aGpu, aMotherboard, aPsu, aStorage } from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { POWER_RULES } from "./power.js";

function byId(id: string): Rule {
  const rule = POWER_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

// Default build draws 487W on a 850W supply.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // PSU_WATTAGE_MIN — boundary at exactly the estimated load
  { rule: "PSU_WATTAGE_MIN", name: "ample wattage", build: aBuild(), fires: false },
  { rule: "PSU_WATTAGE_MIN", name: "exactly meets the load",
    build: aBuild({ psu: aPsu({ wattage: 487 }) }), fires: false },
  { rule: "PSU_WATTAGE_MIN", name: "one watt short",
    build: aBuild({ psu: aPsu({ wattage: 486 }) }), fires: true },

  // PSU_HEADROOM_LOW — fires between load and 1.25x (487 × 1.25 = 608.75)
  { rule: "PSU_HEADROOM_LOW", name: "comfortable headroom", build: aBuild(), fires: false },
  { rule: "PSU_HEADROOM_LOW", name: "meets load but under 25% spare",
    build: aBuild({ psu: aPsu({ wattage: 550 }) }), fires: true },
  { rule: "PSU_HEADROOM_LOW", name: "silent when the supply is undersized",
    build: aBuild({ psu: aPsu({ wattage: 400 }) }), fires: false },

  // PSU_OVERSIZED — 487 × 2.5 = 1217.5
  { rule: "PSU_OVERSIZED", name: "sensibly sized", build: aBuild(), fires: false },
  { rule: "PSU_OVERSIZED", name: "more than 2.5x the load",
    build: aBuild({ psu: aPsu({ wattage: 1300 }) }), fires: true },

  // PSU_EPS_CONNECTORS
  { rule: "PSU_EPS_CONNECTORS", name: "enough CPU power cables", build: aBuild(), fires: false },
  { rule: "PSU_EPS_CONNECTORS", name: "board needs two, supply has one",
    build: aBuild({
      motherboard: aMotherboard({ epsConnectorsRequired: 2 }),
      psu: aPsu({ connectors: { eps8: 1, pcie8: 2, "12v_2x6": 1, sata: 6, molex: 2 } }),
    }), fires: true },

  // PSU_PCIE_CONNECTORS
  { rule: "PSU_PCIE_CONNECTORS", name: "card uses 12V-2x6, no 8-pin needed",
    build: aBuild(), fires: false },
  { rule: "PSU_PCIE_CONNECTORS", name: "card needs three 8-pin, supply has two",
    build: aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 3 }] }) }), fires: true },
  { rule: "PSU_PCIE_CONNECTORS", name: "card needs two 8-pin, supply has two",
    build: aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 2 }] }) }), fires: false },

  // PSU_12VHPWR_NATIVE
  { rule: "PSU_12VHPWR_NATIVE", name: "supply has a native 12V-2x6", build: aBuild(), fires: false },
  { rule: "PSU_12VHPWR_NATIVE", name: "card needs 12V-2x6, supply has none",
    build: aBuild({ psu: aPsu({ connectors: { eps8: 2, pcie8: 4, "12v_2x6": 0, sata: 6, molex: 2 } }) }),
    fires: true },

  // PSU_SATA_CONNECTORS
  { rule: "PSU_SATA_CONNECTORS", name: "one NVMe drive, no SATA needed", build: aBuild(), fires: false },
  { rule: "PSU_SATA_CONNECTORS", name: "seven SATA drives, six connectors",
    build: aBuild({
      storage: Array.from({ length: 7 }, () => aStorage({ interface: "SATA III", formFactor: '2.5"' })),
    }), fires: true },

  // PSU_TRANSIENT_RISK
  { rule: "PSU_TRANSIENT_RISK", name: "ATX 3.1 supply absorbs spikes", build: aBuild(), fires: false },
  { rule: "PSU_TRANSIENT_RISK", name: "spiky card on an older supply with thin margin",
    build: aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 650 }),
    }), fires: true },
  { rule: "PSU_TRANSIENT_RISK", name: "spiky card on an older supply with fat margin",
    build: aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 1000 }),
    }), fires: false },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("power rule quality", () => {
  it("states the estimated load and the supply's rating", () => {
    const [finding] = evaluateRule(aBuild({ psu: aPsu({ wattage: 400 }) }), byId("PSU_WATTAGE_MIN")]);
    expect(finding?.detail).toContain("487");
    expect(finding?.detail).toContain("400");
  });

  it("names the missing connector type and counts", () => {
    const build = aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 3 }] }) });
    const [finding] = evaluateRule(build, byId("PSU_PCIE_CONNECTORS")]);
    expect(finding?.detail).toContain("3");
    expect(finding?.detail).toContain("2");
  });

  it("recommends a real wattage, not an arbitrary number", () => {
    const [finding] = evaluateRule(aBuild({ psu: aPsu({ wattage: 400 }) }), byId("PSU_WATTAGE_MIN")]);
    expect(finding?.fixes[0]?.constraints?.wattage?.gte).toBe(750);
  });
});
```

`PSU_HEADROOM_LOW` staying silent on an undersized supply is the same one-fault-one-finding discipline as Task 6. `PSU_WATTAGE_MIN` already owns that case, and stacking a headroom warning on top of a blocker just adds noise to a problem the user is already being told about.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/power.test.ts
```
Expected: FAIL — `Failed to resolve import "./power.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/power.ts`:
```ts
import { sataDeviceCount } from "../build.js";
import { estimateLoad } from "../power.js";
import type { Build, Rule } from "../types.js";

/** How many connectors of one type the graphics card needs. */
function gpuNeeds(build: Build, type: string): number {
  const connectors = build.gpu?.specs.powerConnectors ?? [];
  return connectors
    .filter((c) => c.type === type)
    .reduce((n, c) => n + c.count, 0);
}

function psuHas(build: Build, type: string): number {
  const connectors = build.psu?.specs.connectors as Record<string, number> | undefined;
  return connectors?.[type] ?? 0;
}

const PSU_WATTAGE_MIN: Rule = {
  id: "PSU_WATTAGE_MIN",
  severity: "BLOCKER",
  requires: ["psu"],
  reads: [
    { category: "psu", field: "wattage" },
    { category: "cpu", field: "pptW" },
    { category: "gpu", field: "tbpW" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW) return null;
    return {
      title: "This power supply isn't powerful enough",
      detail:
        `Your build draws about ${loadW}W under load, but the ${psu.name} provides ` +
        `${psu.specs.wattage}W. We recommend at least ${recommendedPsuW}W to leave headroom.`,
      parts: [psu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Choose a supply of ${recommendedPsuW}W or more`,
        constraints: { wattage: { gte: recommendedPsuW } },
      }],
    };
  },
};

const PSU_HEADROOM_LOW: Rule = {
  id: "PSU_HEADROOM_LOW",
  severity: "WARNING",
  requires: ["psu"],
  supersededBy: ["PSU_WATTAGE_MIN"],
  reads: [
    { category: "psu", field: "wattage" },
    { category: "cpu", field: "pptW" },
    { category: "gpu", field: "tbpW" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    // Undersized supplies are owned by PSU_WATTAGE_MIN via supersededBy.
    if (psu.specs.wattage >= loadW * 1.25) return null;
    const spare = psu.specs.wattage - loadW;
    return {
      title: "This power supply has very little spare capacity",
      detail:
        `Your build draws about ${loadW}W and the ${psu.name} provides ${psu.specs.wattage}W — ` +
        `only ${spare}W spare. Running a supply near its limit makes it louder, less efficient, ` +
        `and leaves no room to upgrade. We suggest ${recommendedPsuW}W.`,
      parts: [psu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Choose a supply of ${recommendedPsuW}W or more`,
        constraints: { wattage: { gte: recommendedPsuW } },
      }],
    };
  },
};

const PSU_OVERSIZED: Rule = {
  id: "PSU_OVERSIZED",
  // A13: excess rated capacity is money spent, not a hazard.
  severity: "OPTIMIZATION",
  requires: ["psu"],
  reads: [
    { category: "psu", field: "wattage" },
    { category: "cpu", field: "pptW" },
    { category: "gpu", field: "tbpW" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage <= loadW * 2.5) return null;
    return {
      title: "This power supply is much larger than you need",
      detail:
        `Your build draws about ${loadW}W, but the ${psu.name} provides ${psu.specs.wattage}W — ` +
        `more than double. A ${recommendedPsuW}W supply would do the same job for less money.`,
      parts: [psu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Consider a ${recommendedPsuW}W supply instead`,
        constraints: { wattage: { gte: recommendedPsuW, lte: Math.round(loadW * 2) } },
      }],
    };
  },
};

const PSU_EPS_CONNECTORS: Rule = {
  id: "PSU_EPS_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "motherboard"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "motherboard", field: "epsConnectorsRequired" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const mb = build.motherboard!;
    const required = mb.specs.epsConnectorsRequired;
    const available = psuHas(build, "eps8");
    if (available >= required) return null;
    return {
      title: "This power supply can't power the motherboard",
      detail:
        `The ${mb.name} needs ${required} CPU power cable${required === 1 ? "" : "s"}, but the ` +
        `${psu.name} has ${available}. Without enough, the system won't start.`,
      parts: [psu.partId, mb.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Choose a supply with at least ${required} CPU power cables`,
      }],
    };
  },
};

const PSU_PCIE_CONNECTORS: Rule = {
  id: "PSU_PCIE_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "gpu"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "gpu", field: "powerConnectors" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const gpu = build.gpu!;
    const required = gpuNeeds(build, "pcie8");
    const available = psuHas(build, "pcie8");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have enough graphics card cables",
      detail:
        `The ${gpu.name} needs ${required} 8-pin PCIe cables, but the ${psu.name} has ` +
        `${available}. Wattage isn't the issue — it's the number of cables.`,
      parts: [psu.partId, gpu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Choose a supply with at least ${required} 8-pin PCIe cables`,
      }],
    };
  },
};

const PSU_12VHPWR_NATIVE: Rule = {
  id: "PSU_12VHPWR_NATIVE",
  severity: "BLOCKER",
  requires: ["psu", "gpu"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "gpu", field: "powerConnectors" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const gpu = build.gpu!;
    const required = gpuNeeds(build, "12v_2x6");
    const available = psuHas(build, "12v_2x6");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have the right graphics card connector",
      detail:
        `The ${gpu.name} uses a 12V-2x6 connector, which the ${psu.name} doesn't provide. ` +
        `Adapters exist but add a failure point at a connector known for heat problems — ` +
        `a supply with a native cable is safer.`,
      parts: [psu.partId, gpu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: "Choose an ATX 3.x supply with a native 12V-2x6 cable",
        constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } },
      }],
    };
  },
};

const PSU_SATA_CONNECTORS: Rule = {
  id: "PSU_SATA_CONNECTORS",
  severity: "BLOCKER",
  requires: ["psu", "storage"],
  reads: [
    { category: "psu", field: "connectors" },
    { category: "storage", field: "interface" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const required = sataDeviceCount(build);
    const available = psuHas(build, "sata");
    if (required <= available) return null;
    return {
      title: "This power supply doesn't have enough drive power cables",
      detail:
        `Your build has ${required} SATA drives, but the ${psu.name} has ${available} ` +
        `SATA power connectors.`,
      parts: [psu.partId, ...build.storage.map((d) => d.partId)],
      fixes: [{
        kind: "swap", category: "psu",
        description: `Choose a supply with at least ${required} SATA power connectors`,
      }],
    };
  },
};

const PSU_TRANSIENT_RISK: Rule = {
  id: "PSU_TRANSIENT_RISK",
  severity: "WARNING",
  requires: ["psu", "gpu"],
  reads: [
    { category: "psu", field: "wattage" },
    { category: "psu", field: "atxVersion" },
    { category: "gpu", field: "transientMultiplier" },
    { category: "gpu", field: "tbpW" },
  ],
  evaluate: (build) => {
    const psu = build.psu!;
    const gpu = build.gpu!;
    const spiky = gpu.specs.transientMultiplier >= 1.8;
    const modern = psu.specs.atxVersion.startsWith("3");
    if (!spiky || modern) return null;
    const { loadW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW * 1.6) return null;
    const spike = Math.round(gpu.specs.tbpW * gpu.specs.transientMultiplier);
    return {
      title: "This graphics card may cause sudden shutdowns with this power supply",
      detail:
        `The ${gpu.name} briefly spikes to around ${spike}W. The ${psu.name} is an ` +
        `ATX ${psu.specs.atxVersion} design, which isn't built to absorb spikes like that, ` +
        `and at ${psu.specs.wattage}W there isn't enough margin to ride them out. ` +
        `This shows up as the PC shutting off mid-game.`,
      parts: [psu.partId, gpu.partId],
      fixes: [{
        kind: "swap", category: "psu",
        description: "Choose an ATX 3.x supply, which is designed for these spikes",
        constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } },
      }],
    };
  },
};

export const POWER_RULES: Rule[] = [
  PSU_WATTAGE_MIN, PSU_HEADROOM_LOW, PSU_OVERSIZED, PSU_EPS_CONNECTORS,
  PSU_PCIE_CONNECTORS, PSU_12VHPWR_NATIVE, PSU_SATA_CONNECTORS, PSU_TRANSIENT_RISK,
];
```

`PSU_TRANSIENT_RISK` is the rule no competitor has, and it explains a symptom users otherwise can't diagnose: a nominally adequate supply tripping over-current protection during a GPU spike, which presents as the machine switching off mid-game. Naming that symptom in the `detail` is the point.

> **Corrections, found while implementing.** The first is the one the Task 4
> note warned about, and it is the highest-severity class of defect in this
> engine.
>
> **1. ⚠ Four rules under-declare their `reads` by seven fields each.**
> `PSU_WATTAGE_MIN`, `PSU_HEADROOM_LOW`, `PSU_OVERSIZED` and
> `PSU_TRANSIENT_RISK` all call `estimateLoad`, which reads **ten** fields
> across six categories. The plan declares three: `psu.wattage`, `cpu.pptW`,
> `gpu.tbpW`.
>
> The seven missing are `gpu.recommendedPsuW`, `memory.moduleCount`,
> `storage.formFactor`, `storage.interface`, `case.includedFans`,
> `cooler.fanCount`, `cooler.type` and `motherboard.chipset`. Every one of them
> feeds the wattage figure these rules block on, and AGENTS.md §4 invariant 4
> makes each an undeclared read — so `PSU_WATTAGE_MIN` would emit **BLOCKER on
> data confidence gating never checked**, with nothing visibly wrong.
>
> The fix is not to paste ten refs into four rules, which drifts the moment
> `estimateLoad` changes. `LOAD_ESTIMATE_READS` is now exported from
> `power.ts`, beside the function it describes, and each rule spreads it. A test
> pins the helper's own set, so adding a field to `estimateLoad` without
> updating it fails rather than silently opening a gating hole in four rules at
> once.
>
> A rule that reads a field directly *and* reaches it through the spread
> declares it twice, which the exact-match `reads` test catches; a local
> `distinct()` dedupes at construction rather than making the rule's own read
> implicit.
>
> **2. `psu.connectors` is a relation array, not an object map.** `psuHas` casts
> it to `Record<string, number>` and indexes by type. The cast compiles, so
> nothing fails at build time — every lookup just returns `undefined` at
> runtime, `?? 0` turns that into zero, and **every connector-counting rule
> fires on every build**. The test fixtures share the assumption, passing
> `connectors: { eps8: 1, … }`. Both corrected to arrays of `{ type, count }`,
> summed by type.
>
> This is the same drift already corrected in the fixtures and again in Task 6's
> `radiatorSupport`. It is worth noting that of the three, only this one would
> have shipped silently: the other two failed to compile.
>
> **3. The three stray `]` recur** in the quality tests.
>
> **4. Non-null assertions throughout**, as Tasks 5 and 6.

- [x] **Step 4: Register the rules**

`packages/engine/src/rules/index.ts`:
```ts
import type { Rule } from "../types.js";
import { CLEARANCE_RULES } from "./clearance.js";
import { PLATFORM_RULES } from "./platform.js";
import { POWER_RULES } from "./power.js";

/** Every compatibility rule. Extended by Tasks 8–9. */
export const ALL_RULES: Rule[] = [...PLATFORM_RULES, ...CLEARANCE_RULES, ...POWER_RULES];
```

- [x] **Step 5: Run the tests**

```bash
pnpm vitest run packages/engine/src
```
Expected: PASS, with the Task 3 baseline still clean.

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/rules
git commit -m "feat(engine): add power delivery rules"
```

---

## Task 8: Storage and connectivity rules

**Files:**
- Create: `packages/engine/src/rules/storage.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/storage.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, `m2DriveCount`, `sataDeviceCount`, `bayCounts`, `fanCount`
- Produces: `STORAGE_RULES: Rule[]` — 4 BLOCKER (`M2_FORM_FACTOR`, `M2_SLOT_COUNT`, `SATA_PORT_COUNT`, `DRIVE_BAY_COUNT`) and 6 WARNING (`M2_DISABLES_SATA`, `M2_REDUCES_GPU_LANES`, `M2_HEATSINK_CLEARANCE`, `USB_C_HEADER_MISSING`, `FAN_HEADER_SHORTAGE`, `ARGB_HEADER_SHORTAGE`)

M.2 lane muxing is the highest-value rule in this file. Populating a chipset M.2 slot silently disables specific SATA ports on many boards, and users discover it when a drive vanishes after a rebuild. No competitor models it.

### Three more spec corrections

Writing this task surfaces three rules from PRD Appendix B that cannot ship as specified:

1. **`FAN_MOUNT_COUNT` is deferred.** It compares purchased fans against case mounts, but case fans are not one of the eight MVP categories — the only fans in a build are `case.includedFans` and `cooler.fanCount`, both of which fit by definition. This rule becomes implementable when fans become a category in Phase 2. **Do not stub it.**
2. **`M2_HEATSINK_CLEARANCE` is downgraded from BLOCKER to WARNING.** Deciding it truly blocks requires knowing the physical position of each M.2 slot relative to the primary PCIe slot, which Appendix A does not capture and which manufacturers publish inconsistently. Emitting BLOCKER on an inference violates PRD §6 principle 2.
3. **`COOLER_TYPE_CASE` moves to Task 9 as INFO.** It concerns custom liquid loops, whose components aren't modelled as parts. The honest output is "we can't validate custom loops," not a pass or a fail.

Revised BLOCKER count: **27 implemented**, 1 deferred (`FAN_MOUNT_COUNT`), 2 reclassified. Update PRD Appendix B to match.

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/storage.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import { aBuild, aCase, aCooler, aMotherboard, aStorage } from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { STORAGE_RULES } from "./storage.js";

function byId(id: string): Rule {
  const rule = STORAGE_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const sata = (ff: string) => aStorage({ interface: "SATA III", formFactor: ff });
const nvme = (ff = "2280") => aStorage({ interface: "PCIe 4.0 x4", formFactor: ff });

// Fixture board: 2 M.2 slots (both take 2280; slot 2 is chipset, shares sata_5/sata_6),
// 4 SATA ports, 6 fan headers, 3 ARGB headers, 1 front USB-C header.
// Fixture case: 2× 2.5" bays, 2× 3.5" bays, front USB-C, 3 included fans.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // M2_FORM_FACTOR
  { rule: "M2_FORM_FACTOR", name: "2280 drive in a 2280 slot", build: aBuild(), fires: false },
  { rule: "M2_FORM_FACTOR", name: "22110 drive with no slot long enough",
    build: aBuild({ storage: [nvme("22110")] }), fires: true },
  { rule: "M2_FORM_FACTOR", name: "two 2260 drives, only one slot takes 2260",
    build: aBuild({ storage: [nvme("2260"), nvme("2260")] }), fires: true },
  { rule: "M2_FORM_FACTOR", name: "M.2 SATA drive in an NVMe-only slot (A15)",
    build: aBuild({
      storage: [aStorage({ interface: "SATA III", formFactor: "2280" })],
      motherboard: aMotherboard({
        m2Slots: [{ key: "M", lengths: ["2280"], protocols: ["nvme"], pcieGen: 5, laneSource: "cpu", sharedWith: [] }],
      }),
    }), fires: true },

  // M2_SLOT_COUNT — boundary at two slots
  { rule: "M2_SLOT_COUNT", name: "two drives, two slots",
    build: aBuild({ storage: [nvme(), nvme()] }), fires: false },
  { rule: "M2_SLOT_COUNT", name: "three drives, two slots",
    build: aBuild({ storage: [nvme(), nvme(), nvme()] }), fires: true },

  // SATA_PORT_COUNT — boundary at four ports
  { rule: "SATA_PORT_COUNT", name: "four SATA drives, four ports",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"')] }), fires: false },
  { rule: "SATA_PORT_COUNT", name: "five SATA drives, four ports",
    build: aBuild({
      storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"'), sata('3.5"')],
      motherboard: aMotherboard({ sataPorts: 4 }),
    }), fires: true },

  // DRIVE_BAY_COUNT — 3.5" bays accept 2.5" drives, so spare large bays absorb small ones
  { rule: "DRIVE_BAY_COUNT", name: "two small, two large — exact fit",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('3.5"'), sata('3.5"')] }), fires: false },
  { rule: "DRIVE_BAY_COUNT", name: "three small drives, spare large bay absorbs one",
    build: aBuild({ storage: [sata('2.5"'), sata('2.5"'), sata('2.5"')] }), fires: false },
  { rule: "DRIVE_BAY_COUNT", name: "three large drives, only two large bays",
    build: aBuild({ storage: [sata('3.5"'), sata('3.5"'), sata('3.5"')] }), fires: true },

  // M2_DISABLES_SATA — second slot shares sata_5 and sata_6
  { rule: "M2_DISABLES_SATA", name: "one drive uses the CPU slot", build: aBuild(), fires: false },
  { rule: "M2_DISABLES_SATA", name: "second drive occupies the sharing slot",
    build: aBuild({ storage: [nvme(), nvme()] }), fires: true },

  // M2_REDUCES_GPU_LANES
  { rule: "M2_REDUCES_GPU_LANES", name: "no slot steals graphics lanes", build: aBuild(), fires: false },
  { rule: "M2_REDUCES_GPU_LANES", name: "populated slot shares the graphics slot's lanes",
    build: aBuild({
      motherboard: aMotherboard({
        m2Slots: [{ key: "M", lengths: ["2280"], protocols: ["nvme"], pcieGen: 5, laneSource: "cpu_shared_x16", sharedWith: [] }],
      }),
    }), fires: true },

  // USB_C_HEADER_MISSING
  { rule: "USB_C_HEADER_MISSING", name: "board has the header", build: aBuild(), fires: false },
  { rule: "USB_C_HEADER_MISSING", name: "case has front USB-C, board has no header",
    build: aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 0, fan: 6, argb: 3, rgb: 1 },
      }),
    }), fires: true },
  { rule: "USB_C_HEADER_MISSING", name: "case has no front USB-C",
    build: aBuild({
      case: aCase({ frontIo: { usbA: 2, usbC: 0, audioJack: true } }),
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 0, fan: 6, argb: 3, rgb: 1 },
      }),
    }), fires: false },

  // FAN_HEADER_SHORTAGE — fixture has 5 fans and 6 headers
  { rule: "FAN_HEADER_SHORTAGE", name: "enough headers", build: aBuild(), fires: false },
  { rule: "FAN_HEADER_SHORTAGE", name: "nine fans, six headers",
    build: aBuild({ case: aCase({ includedFans: 7 }), cooler: aCooler({ fanCount: 2 }) }), fires: true },

  // ARGB_HEADER_SHORTAGE
  { rule: "ARGB_HEADER_SHORTAGE", name: "no RGB parts", build: aBuild(), fires: false },

  // M2_HEATSINK_CLEARANCE
  { rule: "M2_HEATSINK_CLEARANCE", name: "bare drive", build: aBuild(), fires: false },
  { rule: "M2_HEATSINK_CLEARANCE", name: "tall aftermarket heatsink",
    build: aBuild({ storage: [aStorage({ heatsinkIncluded: true, heatsinkHeightMm: 22 })] }), fires: true },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("storage rule quality", () => {
  it("names which SATA ports get disabled", () => {
    const build = aBuild({ storage: [nvme(), nvme()] });
    const [finding] = evaluateRule(build, byId("M2_DISABLES_SATA")]);
    expect(finding?.detail).toContain("SATA 5");
    expect(finding?.detail).toContain("SATA 6");
  });

  it("keeps M2_HEATSINK_CLEARANCE a warning, not a blocker", () => {
    expect(byId("M2_HEATSINK_CLEARANCE").severity).toBe("WARNING");
  });

  it("does not define FAN_MOUNT_COUNT — it is deferred until fans are a category", () => {
    expect(STORAGE_RULES.find((r) => r.id === "FAN_MOUNT_COUNT")).toBeUndefined();
  });
});
```

The "two 2260 drives, only one slot takes 2260" case is the reason `M2_FORM_FACTOR` needs real assignment logic rather than a per-drive check. Each drive individually has a home; together they don't. A naive implementation passes this build and the user finds out with the case open.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/storage.test.ts
```
Expected: FAIL — `Failed to resolve import "./storage.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/storage.ts`:
```ts
import { bayCounts, m2DriveCount, sataDeviceCount } from "../build.js";
import { fanCount } from "../power.js";
import type { Build, Rule } from "../types.js";

interface M2Slot {
  key: string;
  lengths: string[];
  /** A15: which protocols the slot is wired for. A 2280 SATA drive does not
   *  work in an NVMe-only slot, so length alone cannot decide fit. */
  protocols: ("nvme" | "sata")[];
  pcieGen: number;
  laneSource: string;
  sharedWith: string[];
}

/** The protocol an M.2 drive speaks, derived from its interface string. */
function protocolOf(drive: { specs: { interface: string } }): "nvme" | "sata" {
  return drive.specs.interface.startsWith("SATA") ? "sata" : "nvme";
}

function slotAccepts(slot: M2Slot, drive: { specs: { interface: string; formFactor: string } }): boolean {
  return slot.lengths.includes(drive.specs.formFactor) && slot.protocols.includes(protocolOf(drive));
}

const M2_FORM_FACTORS = new Set(["2230", "2242", "2260", "2280", "22110"]);

function m2Drives(build: Build) {
  return build.storage.filter((d) => M2_FORM_FACTORS.has(d.specs.formFactor));
}

function slotsOf(build: Build): M2Slot[] {
  return (build.motherboard?.specs.m2Slots ?? []) as M2Slot[];
}

/**
 * Assigns each M.2 drive to a slot that accepts its length, most-constrained
 * drive first. Returns the drives that could not be placed.
 *
 * A per-drive check is not sufficient: two 2260 drives can each individually
 * fit a board with one 2260-capable slot, yet not fit together.
 */
function unplaceableDrives(build: Build) {
  const slots = slotsOf(build);
  const taken = new Set<number>();
  const drives = [...m2Drives(build)].sort(
    (a, b) =>
      slots.filter((s) => slotAccepts(s, a)).length -
      slots.filter((s) => slotAccepts(s, b)).length,
  );

  const unplaceable = [];
  for (const drive of drives) {
    const index = slots.findIndex((slot, i) => !taken.has(i) && slotAccepts(slot, drive));
    if (index === -1) unplaceable.push(drive);
    else taken.add(index);
  }
  return unplaceable;
}

/** Which slots end up occupied, in the same order the assignment chose them. */
function occupiedSlots(build: Build): M2Slot[] {
  const slots = slotsOf(build);
  const count = Math.min(m2DriveCount(build), slots.length);
  return slots.slice(0, count);
}

const M2_FORM_FACTOR: Rule = {
  id: "M2_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build) => {
    const unplaceable = unplaceableDrives(build);
    if (unplaceable.length === 0) return null;
    const mb = build.motherboard!;
    const sizes = [...new Set(slotsOf(build).flatMap((s) => s.lengths))].join(", ");
    const drive = unplaceable[0]!;
    return {
      title: "This drive won't fit any slot on the motherboard",
      detail:
        `The ${drive.name} is ${drive.specs.formFactor} size. The ${mb.name} has slots for ` +
        `${sizes}${unplaceable.length > 1 ? `, and ${unplaceable.length} drives can't be placed` : ""}.`,
      parts: [mb.partId, ...unplaceable.map((d) => d.partId)],
      fixes: [{
        kind: "swap", category: "storage",
        description: `Choose a drive in ${sizes} size`,
        constraints: { formFactor: { oneOf: [...new Set(slotsOf(build).flatMap((s) => s.lengths))] } },
      }],
    };
  },
};

const M2_SLOT_COUNT: Rule = {
  id: "M2_SLOT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build) => {
    const drives = m2DriveCount(build);
    const slots = slotsOf(build).length;
    if (drives <= slots) return null;
    const mb = build.motherboard!;
    return {
      title: "You have more M.2 drives than slots",
      detail:
        `Your build has ${drives} M.2 drives, but the ${mb.name} has ${slots} M.2 slots.`,
      parts: [mb.partId, ...m2Drives(build).map((d) => d.partId)],
      fixes: [
        { kind: "remove", category: "storage", description: `Remove ${drives - slots} M.2 drive(s)` },
        { kind: "swap", category: "motherboard", description: `Choose a board with at least ${drives} M.2 slots` },
      ],
    };
  },
};

const SATA_PORT_COUNT: Rule = {
  id: "SATA_PORT_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "interface" },
    { category: "motherboard", field: "sataPorts" },
  ],
  evaluate: (build) => {
    const drives = sataDeviceCount(build);
    const mb = build.motherboard!;
    if (drives <= mb.specs.sataPorts) return null;
    return {
      title: "You have more SATA drives than ports",
      detail:
        `Your build has ${drives} SATA drives, but the ${mb.name} has ${mb.specs.sataPorts} ports.`,
      parts: [mb.partId],
      fixes: [{
        kind: "swap", category: "motherboard",
        description: `Choose a board with at least ${drives} SATA ports`,
        constraints: { sataPorts: { gte: drives } },
      }],
    };
  },
};

const DRIVE_BAY_COUNT: Rule = {
  id: "DRIVE_BAY_COUNT",
  severity: "BLOCKER",
  requires: ["storage", "case"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "case", field: "bays25" },
    { category: "case", field: "bays35" },
  ],
  evaluate: (build) => {
    const { small, large } = bayCounts(build);
    const pcCase = build.case!;
    const { bays25, bays35 } = pcCase.specs;
    // 3.5" bays accept 2.5" drives, so spare large bays absorb small ones.
    const largeShort = Math.max(0, large - bays35);
    const spareLarge = Math.max(0, bays35 - large);
    const smallShort = Math.max(0, small - bays25 - spareLarge);
    if (largeShort === 0 && smallShort === 0) return null;
    const parts: string[] = [];
    if (largeShort > 0) parts.push(`${largeShort} more 3.5" bay${largeShort === 1 ? "" : "s"}`);
    if (smallShort > 0) parts.push(`${smallShort} more 2.5" bay${smallShort === 1 ? "" : "s"}`);
    return {
      title: "This case doesn't have enough drive bays",
      detail:
        `Your build needs ${parts.join(" and ")}. The ${pcCase.name} has ${bays35} 3.5" ` +
        `and ${bays25} 2.5" bays.`,
      parts: [pcCase.partId, ...build.storage.map((d) => d.partId)],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a case with more drive bays" },
        { kind: "remove", category: "storage", description: "Remove a drive, or switch one to M.2" },
      ],
    };
  },
};

const M2_DISABLES_SATA: Rule = {
  id: "M2_DISABLES_SATA",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build) => {
    const disabled = occupiedSlots(build).flatMap((slot) => slot.sharedWith);
    if (disabled.length === 0) return null;
    const mb = build.motherboard!;
    const readable = disabled.map((p) => p.replace(/^sata_/, "SATA ")).join(" and ");
    return {
      title: "Installing this M.2 drive switches off some SATA ports",
      detail:
        `On the ${mb.name}, the M.2 slot this drive uses shares its connection with ` +
        `${readable}. Those ports stop working while the drive is installed. ` +
        `This is normal, but plan around it if you're using SATA drives.`,
      parts: [mb.partId, ...m2Drives(build).map((d) => d.partId)],
      fixes: [],
    };
  },
};

const M2_REDUCES_GPU_LANES: Rule = {
  id: "M2_REDUCES_GPU_LANES",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "formFactor" },
    { category: "motherboard", field: "m2Slots" },
  ],
  evaluate: (build) => {
    const sharing = occupiedSlots(build).filter((s) => s.laneSource.includes("shared_x16"));
    if (sharing.length === 0) return null;
    const mb = build.motherboard!;
    return {
      title: "This M.2 drive halves the graphics card's connection speed",
      detail:
        `On the ${mb.name}, the M.2 slot this drive uses borrows lanes from the graphics ` +
        `card slot, dropping it from x16 to x8. Real-world impact is usually small — a few ` +
        `percent — but it's worth knowing.`,
      parts: [mb.partId],
      fixes: [],
    };
  },
};

const M2_HEATSINK_CLEARANCE: Rule = {
  id: "M2_HEATSINK_CLEARANCE",
  severity: "WARNING",
  requires: ["storage", "motherboard"],
  reads: [
    { category: "storage", field: "heatsinkIncluded" },
    { category: "storage", field: "heatsinkHeightMm" },
  ],
  evaluate: (build) => {
    const tall = m2Drives(build).filter(
      (d) => d.specs.heatsinkIncluded && d.specs.heatsinkHeightMm > 15,
    );
    if (tall.length === 0) return null;
    const drive = tall[0]!;
    return {
      title: "This drive's heatsink may not clear the graphics card",
      detail:
        `The ${drive.name} has a ${drive.specs.heatsinkHeightMm}mm heatsink. On boards where ` +
        `an M.2 slot sits directly under the graphics card, tall heatsinks don't fit. ` +
        `Check your motherboard's layout, or use the board's own M.2 heatsink instead.`,
      parts: [drive.partId],
      fixes: [{
        kind: "swap", category: "storage",
        description: "Choose a drive without a tall heatsink",
        constraints: { heatsinkHeightMm: { lte: 15 } },
      }],
    };
  },
};

const USB_C_HEADER_MISSING: Rule = {
  id: "USB_C_HEADER_MISSING",
  severity: "WARNING",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "frontIo" },
  ],
  evaluate: (build) => {
    const mb = build.motherboard!;
    const pcCase = build.case!;
    if (pcCase.specs.frontIo.usbC === 0) return null;
    if (mb.specs.internalHeaders.usbCFront > 0) return null;
    return {
      title: "The case's front USB-C port won't work",
      detail:
        `The ${pcCase.name} has a front USB-C port, but the ${mb.name} has no USB-C header ` +
        `to connect it to. Everything else works — that one port stays dead.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [{
        kind: "swap", category: "motherboard",
        description: "Choose a board with a front USB-C header",
        constraints: { internalHeaders: { gte: 1 } },
      }],
    };
  },
};

const FAN_HEADER_SHORTAGE: Rule = {
  id: "FAN_HEADER_SHORTAGE",
  severity: "WARNING",
  requires: ["motherboard"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "case", field: "includedFans" },
    { category: "cooler", field: "fanCount" },
  ],
  evaluate: (build) => {
    const fans = fanCount(build);
    const mb = build.motherboard!;
    const headers = mb.specs.internalHeaders.fan;
    if (fans <= headers) return null;
    return {
      title: "You have more fans than the motherboard can control",
      detail:
        `Your build has ${fans} fans but the ${mb.name} has ${headers} fan headers. ` +
        `A fan hub or splitter cable solves this for a few dollars.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add a fan hub or splitter" }],
    };
  },
};

const ARGB_HEADER_SHORTAGE: Rule = {
  id: "ARGB_HEADER_SHORTAGE",
  severity: "WARNING",
  requires: ["motherboard", "memory"],
  reads: [
    { category: "motherboard", field: "internalHeaders" },
    { category: "memory", field: "rgb" },
  ],
  evaluate: (build) => {
    const mb = build.motherboard!;
    // Memory lights over the board, not a header; only cooler and case fans need one.
    const devices =
      (build.cooler?.specs.fanCount ?? 0) > 0 && build.cooler?.specs.type === "aio" ? 1 : 0;
    const headers = mb.specs.internalHeaders.argb;
    if (devices <= headers) return null;
    return {
      title: "You have more lighting devices than headers",
      detail:
        `Your build has ${devices} addressable lighting devices but the ${mb.name} has ` +
        `${headers} ARGB headers. A splitter solves this.`,
      parts: [mb.partId],
      fixes: [{ kind: "add", category: "motherboard", description: "Add an ARGB splitter" }],
    };
  },
};

export const STORAGE_RULES: Rule[] = [
  M2_FORM_FACTOR, M2_SLOT_COUNT, SATA_PORT_COUNT, DRIVE_BAY_COUNT,
  M2_DISABLES_SATA, M2_REDUCES_GPU_LANES, M2_HEATSINK_CLEARANCE,
  USB_C_HEADER_MISSING, FAN_HEADER_SHORTAGE, ARGB_HEADER_SHORTAGE,
];
```

> **Corrections, found while implementing.**
>
> **1. ⚠ `occupiedSlots` was fixed here rather than deferred to Task 10.** The
> paragraph this replaces acknowledged that deriving occupancy as
> `slots.slice(0, driveCount)` is "true for the common case and wrong at the
> margins", and deferred a corpus case to Task 10. That is the wrong call for
> the piece of this engine least likely to be replicated, so the assignment now
> returns its actual placements and occupancy is read off them.
>
> The margin is not exotic. The fixture board's first slot takes 2280 only, so a
> **lone 2260 drive** necessarily occupies the second slot — the one that mutes
> `sata_5` and `sata_6`. Declared-order occupancy reports the first slot and
> `M2_DISABLES_SATA` **stays silent about ports that really do stop working**.
> Verified by reverting to the plan's version: exactly three tests fail,
> including that case, and nothing else moves. Note the direction — this is a
> false *negative* on the rule the task calls its highest-value, which is the
> failure the confidence model cannot catch because nothing was uncertain.
>
> **2. `M2_FORM_FACTOR` and both lane-muxing rules under-declare `reads`.** A15
> made `slotAccepts` filter on protocol, which reads `storage.interface` via
> `protocolOf`. None of the three declared it. `M2_HEATSINK_CLEARANCE` likewise
> omits `storage.formFactor`, which `m2Drives` uses to select its candidates.
>
> **3. `ARGB_HEADER_SHORTAGE` declares a field it never reads and omits two it
> does.** It lists `memory.rgb`, but the predicate counts only AIO coolers —
> memory lights address the board directly rather than consuming a header, so
> the comment beside it is right and the declaration is wrong. It reads
> `cooler.type` and `cooler.fanCount`, neither declared. `memory` is also
> dropped from `requires`, since nothing in the predicate needs it.
>
> **4. The m2Slot child field is `slotKey`, not `key`** — the test fixtures use
> `key`, which is the same schema drift as Tasks 2, 6 and 7.
>
> **5. `slot.lengths.includes(drive.specs.formFactor)` does not typecheck.**
> The schema types `lengths` as the narrow M.2 length union while
> `storage.formFactor` is a plain string covering 2.5" and 3.5" too, so
> `includes` rejects it as non-overlapping. `some((l) => l === …)` compares
> without a cast.
>
> **6. `USB_C_HEADER_MISSING` constrained a json field, not a scalar** —
> `internalHeaders: { gte: 1 }`. Now `"internalHeaders.usbCFront"`, per the
> dotted-path convention settled in Task 6.
>
> **7. The stray `]`** recurs at `byId("M2_DISABLES_SATA")]`.

- [x] **Step 4: Register the rules**

`packages/engine/src/rules/index.ts`:
```ts
import type { Rule } from "../types.js";
import { CLEARANCE_RULES } from "./clearance.js";
import { PLATFORM_RULES } from "./platform.js";
import { POWER_RULES } from "./power.js";
import { STORAGE_RULES } from "./storage.js";

/** Every compatibility rule. Extended by Task 9. */
export const ALL_RULES: Rule[] = [
  ...PLATFORM_RULES, ...CLEARANCE_RULES, ...POWER_RULES, ...STORAGE_RULES,
];
```

- [x] **Step 5: Run the tests**

```bash
pnpm vitest run packages/engine/src
```
Expected: PASS, baseline still clean.

- [x] **Step 6: Commit**

```bash
git add packages/engine/src/rules
git commit -m "feat(engine): add storage and connectivity rules"
```

---

## Task 9: Firmware, memory-class and electrical rules

**Files:**
- Create: `packages/engine/src/rules/electrical.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/electrical.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, fixtures
- Produces: `ELECTRICAL_RULES: Rule[]` — 3 BLOCKER (`CPU_BOARD_FIRMWARE_SUPPORT`, `MEMORY_MODULE_CLASS`, `FRONT_IO_ELECTRICAL_MATCH`) and 4 WARNING (`GPU_POWER_CABLE_CLEARANCE`, `COOLER_TDP_INSUFFICIENT`, `MEM_SPEED_UNSUPPORTED`, `MEM_4DIMM_HIGH_SPEED`)

These are the gaps adversarial review found. Two of them are no-POST failures — the user builds the machine and it never turns on, which is the worst experience this product can produce. One can physically damage hardware.

`CPU_BOARD_FIRMWARE_SUPPORT` **replaces** Appendix B's `BIOS_UPDATE_REQUIRED`, which was under-severe: a CPU absent from the board's support list, on a board with no BIOS Flashback, is not a warning. It is a machine that will not start.

### Spec fields this task requires — amendments to P1

Add these before implementing. Each is a BLOCKER-relevant field and belongs in P1's coverage test and PRD Appendix A.

| Category | Field | Type | Why |
|---|---|---|---|
| motherboard | `cpuSupport` | `relation()` — `{ cpuMpn, minBiosVersion }` | Which CPUs the board supports and from which BIOS. Matches against `PartOf.mpn`, which is a part-level identifier, not a spec field |
| motherboard | `shippedBiosVersion` | `text`, nullable | What is actually on the board in the box. Null means unknown, which downgrades severity rather than assuming the best |
| memory | `moduleClass` | `enumOf(["UDIMM","CUDIMM","RDIMM","LRDIMM","SODIMM"])` | RDIMM in a consumer board fails memory training. Not expressible via the existing `ecc`/`registered` booleans |
| cpu | `supportedModuleClasses` | `textArray` | The other half of the same check |
| case | `lightingConnector` | `enumOf(["argb_5v","rgb_12v"])`, nullable | 5V ARGB devices on a 12V header are destroyed |
| case | `sidePanelClearanceMm` | `int`, nullable | Space between the graphics card and the side panel, for power-cable bend radius |

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/electrical.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import { aBuild, aCase, aCooler, aCpu, aGpu, aMemory, aMotherboard } from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { ELECTRICAL_RULES } from "./electrical.js";

function byId(id: string): Rule {
  const rule = ELECTRICAL_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

// Fixture board: supports the fixture CPU from BIOS 1.20, ships with 2.10,
// has Flashback. Fixture CPU: pptW 88, maxMemorySpeedMts 5600, UDIMM.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // CPU_BOARD_FIRMWARE_SUPPORT
  { rule: "CPU_BOARD_FIRMWARE_SUPPORT", name: "supported, shipped BIOS new enough",
    build: aBuild(), fires: false },
  { rule: "CPU_BOARD_FIRMWARE_SUPPORT", name: "CPU absent from the support list",
    build: aBuild({ motherboard: aMotherboard({ cpuSupport: [] }) }), fires: true },
  { rule: "CPU_BOARD_FIRMWARE_SUPPORT", name: "shipped BIOS too old, but board has Flashback",
    build: aBuild({ motherboard: aMotherboard({ shippedBiosVersion: "1.00" }) }), fires: true },
  { rule: "CPU_BOARD_FIRMWARE_SUPPORT", name: "shipped BIOS unknown",
    build: aBuild({ motherboard: aMotherboard({ shippedBiosVersion: null }) }), fires: true },

  // MEMORY_MODULE_CLASS
  { rule: "MEMORY_MODULE_CLASS", name: "UDIMM in a consumer board", build: aBuild(), fires: false },
  { rule: "MEMORY_MODULE_CLASS", name: "RDIMM in a consumer board",
    build: aBuild({ memory: [aMemory({ moduleClass: "RDIMM" })] }), fires: true },
  { rule: "MEMORY_MODULE_CLASS", name: "second kit is the wrong class",
    build: aBuild({ memory: [aMemory(), aMemory({ moduleClass: "RDIMM" })] }), fires: true },

  // FRONT_IO_ELECTRICAL_MATCH
  { rule: "FRONT_IO_ELECTRICAL_MATCH", name: "5V case lighting, 5V header available",
    build: aBuild(), fires: false },
  { rule: "FRONT_IO_ELECTRICAL_MATCH", name: "5V case lighting, board has only 12V headers",
    build: aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 2 },
      }),
    }), fires: true },
  { rule: "FRONT_IO_ELECTRICAL_MATCH", name: "case has no lighting at all",
    build: aBuild({
      case: aCase({ lightingConnector: null }),
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 2 },
      }),
    }), fires: false },

  // GPU_POWER_CABLE_CLEARANCE — boundary at 35mm
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "roomy case", build: aBuild(), fires: false },
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "exactly the minimum bend clearance",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: 35 }) }), fires: false },
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "1mm under the minimum",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: 34 }) }), fires: true },
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "unknown clearance — cannot determine, stays silent",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: null }) }), fires: false },
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "card uses 8-pin, not 12V-2x6",
    build: aBuild({
      case: aCase({ sidePanelClearanceMm: 20 }),
      gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 2 }] }),
    }), fires: false },

  // COOLER_TDP_INSUFFICIENT
  { rule: "COOLER_TDP_INSUFFICIENT", name: "250W cooler, 88W CPU", build: aBuild(), fires: false },
  { rule: "COOLER_TDP_INSUFFICIENT", name: "65W cooler, 200W CPU",
    build: aBuild({ cooler: aCooler({ tdpRatingW: 65 }), cpu: aCpu({ pptW: 200 }) }), fires: true },

  // MEM_SPEED_UNSUPPORTED
  { rule: "MEM_SPEED_UNSUPPORTED", name: "6000 on a 5600 CPU — needs EXPO, expected",
    build: aBuild(), fires: true },
  { rule: "MEM_SPEED_UNSUPPORTED", name: "at the official speed",
    build: aBuild({ memory: [aMemory({ speedMts: 5600 })] }), fires: false },

  // MEM_4DIMM_HIGH_SPEED
  { rule: "MEM_4DIMM_HIGH_SPEED", name: "two sticks at 6000", build: aBuild(), fires: false },
  { rule: "MEM_4DIMM_HIGH_SPEED", name: "four sticks at 6000",
    build: aBuild({ memory: [aMemory({ moduleCount: 4 })] }), fires: true },
  { rule: "MEM_4DIMM_HIGH_SPEED", name: "four sticks at a conservative speed",
    build: aBuild({ memory: [aMemory({ moduleCount: 4, speedMts: 5200 })] }), fires: false },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("electrical rule quality", () => {
  it("blocks an unsupported CPU rather than warning", () => {
    const build = aBuild({ motherboard: aMotherboard({ cpuSupport: [] }) });
    expect(evaluateRule(build, byId("CPU_BOARD_FIRMWARE_SUPPORT"))[0]?.severity).toBe("BLOCKER");
  });

  it("downgrades to a warning when only the shipped BIOS is the problem", () => {
    const build = aBuild({ motherboard: aMotherboard({ shippedBiosVersion: "1.00" }) });
    const [finding] = evaluateRule(build, byId("CPU_BOARD_FIRMWARE_SUPPORT"));
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.detail).toContain("BIOS Flashback");
  });

  it("blocks when an old BIOS cannot be flashed without a working CPU", () => {
    const build = aBuild({
      motherboard: aMotherboard({ shippedBiosVersion: "1.00", biosFlashback: false }),
    });
    expect(evaluateRule(build, byId("CPU_BOARD_FIRMWARE_SUPPORT"))[0]?.severity).toBe("BLOCKER");
  });

  it("warns about damage, not inconvenience, for a lighting voltage mismatch", () => {
    const build = aBuild({
      motherboard: aMotherboard({
        internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 2 },
      }),
    });
    expect(evaluateRule(build, byId("FRONT_IO_ELECTRICAL_MATCH"))[0]?.detail).toMatch(/damage|destroy/i);
  });
});
```

Note the three-way outcome on `CPU_BOARD_FIRMWARE_SUPPORT`. Unsupported CPU → BLOCKER. Old BIOS with Flashback → WARNING, because the user can fix it without a second CPU. Old BIOS *without* Flashback → BLOCKER, because they cannot. The same underlying fact produces different severities depending on whether a recovery path exists, and that distinction is the whole value of the rule.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/electrical.test.ts
```
Expected: FAIL — `Failed to resolve import "./electrical.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/electrical.ts`:
```ts
import type { Build, Rule, RuleResult } from "../types.js";

/** Compares dotted version strings numerically: "2.10" > "1.00", "2.10" > "2.9". */
function versionAtLeast(actual: string, required: string): boolean {
  const a = actual.split(".").map(Number);
  const r = required.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, r.length); i += 1) {
    const x = a[i] ?? 0;
    const y = r[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

/** Minimum space a 12V-2x6 plug and its cable need before the side panel. */
const CABLE_BEND_CLEARANCE_MM = 35;

const CPU_BOARD_FIRMWARE_SUPPORT: Rule = {
  id: "CPU_BOARD_FIRMWARE_SUPPORT",
  severity: "BLOCKER",
  requires: ["cpu", "motherboard"],
  reads: [
    { category: "motherboard", field: "cpuSupport" },
    { category: "motherboard", field: "shippedBiosVersion" },
    { category: "motherboard", field: "biosFlashback" },
  ],
  evaluate: (build): RuleResult | null => {
    const cpu = build.cpu!;
    const mb = build.motherboard!;
    const entry = mb.specs.cpuSupport.find((e) => e.cpuMpn === cpu.mpn);

    if (entry === undefined) {
      return {
        title: "This motherboard doesn't support this processor",
        detail:
          `The ${cpu.name} is not on the ${mb.name}'s supported processor list. ` +
          `Even with a matching socket, the board will not start with it.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          { kind: "swap", category: "motherboard", description: "Choose a board that supports this processor" },
          { kind: "swap", category: "cpu", description: "Choose a processor this board supports" },
        ],
      };
    }

    const shipped = mb.specs.shippedBiosVersion;
    if (shipped !== null && versionAtLeast(shipped, entry.minBiosVersion)) return null;

    const unknown = shipped === null;
    if (mb.specs.biosFlashback) {
      return {
        title: unknown
          ? "This board may need a BIOS update before it starts"
          : "This board needs a BIOS update before it starts",
        detail:
          `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer. ` +
          (unknown
            ? `We don't know which version this board ships with. `
            : `This board ships with ${shipped}. `) +
          `It has BIOS Flashback, so you can update it from a USB stick without ` +
          `installing a processor first. Do this before assembling.`,
        parts: [cpu.partId, mb.partId],
        fixes: [],
      };
    }

    return {
      title: "This combination will not start out of the box",
      detail:
        `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer, ` +
        (unknown ? `and we cannot confirm what this board ships with. ` : `but this board ships with ${shipped}. `) +
        `The ${mb.name} has no BIOS Flashback, so updating requires an older ` +
        `processor you probably don't have.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        { kind: "swap", category: "motherboard", description: "Choose a board with BIOS Flashback",
          constraints: { biosFlashback: { oneOf: ["true"] } } },
      ],
    };
  },
};

const MEMORY_MODULE_CLASS: Rule = {
  id: "MEMORY_MODULE_CLASS",
  severity: "BLOCKER",
  requires: ["memory", "cpu"],
  reads: [
    { category: "memory", field: "moduleClass" },
    { category: "cpu", field: "supportedModuleClasses" },
  ],
  evaluate: (build) => {
    const cpu = build.cpu!;
    const kit = build.memory.find(
      (k) => !cpu.specs.supportedModuleClasses.includes(k.specs.moduleClass),
    );
    if (kit === undefined) return null;
    return {
      title: "This type of memory won't work with this processor",
      detail:
        `The ${kit.name} is ${kit.specs.moduleClass} memory. The ${cpu.name} takes ` +
        `${cpu.specs.supportedModuleClasses.join(" or ")}. These are electrically ` +
        `different and the system will not start — this is not the same as DDR4 versus DDR5.`,
      parts: [kit.partId, cpu.partId],
      fixes: [{
        kind: "swap", category: "memory",
        description: `Choose ${cpu.specs.supportedModuleClasses.join(" or ")} memory`,
        constraints: { moduleClass: { oneOf: cpu.specs.supportedModuleClasses } },
      }],
    };
  },
};

const FRONT_IO_ELECTRICAL_MATCH: Rule = {
  id: "FRONT_IO_ELECTRICAL_MATCH",
  severity: "BLOCKER",
  requires: ["case", "motherboard"],
  reads: [
    { category: "case", field: "lightingConnector" },
    { category: "motherboard", field: "internalHeaders" },
  ],
  evaluate: (build) => {
    const pcCase = build.case!;
    const mb = build.motherboard!;
    const connector = pcCase.specs.lightingConnector;
    if (connector === null) return null;

    const headers = mb.specs.internalHeaders;
    if (connector === "argb_5v" && headers.argb === 0 && headers.rgb > 0) {
      return {
        title: "Connecting this case's lighting could destroy it",
        detail:
          `The ${pcCase.name} uses 5V addressable lighting, but the ${mb.name} only has ` +
          `12V RGB headers. The connectors physically fit, and plugging one into the ` +
          `other applies 12V to 5V devices and permanently damages them. ` +
          `The lighting simply cannot be connected to this board.`,
        parts: [pcCase.partId, mb.partId],
        fixes: [{
          kind: "swap", category: "motherboard",
          description: "Choose a board with a 5V addressable (ARGB) header",
        }],
      };
    }
    return null;
  },
};

const GPU_POWER_CABLE_CLEARANCE: Rule = {
  id: "GPU_POWER_CABLE_CLEARANCE",
  severity: "WARNING",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "powerConnectors" },
    { category: "case", field: "sidePanelClearanceMm" },
  ],
  evaluate: (build) => {
    const gpu = build.gpu!;
    const pcCase = build.case!;
    const uses12v = gpu.specs.powerConnectors.some((c) => c.type === "12v_2x6");
    if (!uses12v) return null;

    const clearance = pcCase.specs.sidePanelClearanceMm;
    // Unknown clearance cannot be judged. Staying silent is correct — a guess
    // here would be a warning the user cannot act on.
    if (clearance === null) return null;
    if (clearance >= CABLE_BEND_CLEARANCE_MM) return null;

    return {
      title: "The graphics card's power cable may not fit beside the side panel",
      detail:
        `The ${gpu.name} uses a 12V-2x6 connector on its top edge. The cable needs about ` +
        `${CABLE_BEND_CLEARANCE_MM}mm to bend safely, but the ${pcCase.name} leaves ` +
        `${clearance}mm. Forcing the bend stresses a connector with a known history of ` +
        `overheating, and the side panel may not close.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        { kind: "swap", category: "case", description: `Choose a case with at least ${CABLE_BEND_CLEARANCE_MM}mm of side clearance`,
          constraints: { sidePanelClearanceMm: { gte: CABLE_BEND_CLEARANCE_MM } } },
        { kind: "add", category: "gpu", description: "Use a 90-degree adapter cable rated for this connector" },
      ],
    };
  },
};

const COOLER_TDP_INSUFFICIENT: Rule = {
  id: "COOLER_TDP_INSUFFICIENT",
  severity: "WARNING",
  requires: ["cooler", "cpu"],
  reads: [
    { category: "cooler", field: "tdpRatingW" },
    { category: "cpu", field: "pptW" },
  ],
  evaluate: (build) => {
    const cooler = build.cooler!;
    const cpu = build.cpu!;
    if (cooler.specs.tdpRatingW >= cpu.specs.pptW) return null;
    return {
      title: "This cooler may not keep up with this processor",
      detail:
        `The ${cpu.name} can draw ${cpu.specs.pptW}W under sustained load, but the ` +
        `${cooler.name} is rated for ${cooler.specs.tdpRatingW}W. The system will run, ` +
        `but the processor will slow itself down to stay cool, and the fans will be loud.`,
      parts: [cooler.partId, cpu.partId],
      fixes: [{
        kind: "swap", category: "cooler",
        description: `Choose a cooler rated for at least ${cpu.specs.pptW}W`,
        constraints: { tdpRatingW: { gte: cpu.specs.pptW } },
      }],
    };
  },
};

const MEM_SPEED_UNSUPPORTED: Rule = {
  id: "MEM_SPEED_UNSUPPORTED",
  severity: "WARNING",
  requires: ["memory", "cpu"],
  reads: [
    { category: "memory", field: "speedMts" },
    { category: "memory", field: "profileType" },
    { category: "cpu", field: "maxMemorySpeedMts" },
  ],
  evaluate: (build) => {
    const cpu = build.cpu!;
    const kit = build.memory.find((k) => k.specs.speedMts > cpu.specs.maxMemorySpeedMts);
    if (kit === undefined) return null;
    return {
      title: "This memory runs slower than advertised until you switch a setting on",
      detail:
        `The ${kit.name} is rated ${kit.specs.speedMts} MT/s, but the ${cpu.name} officially ` +
        `supports ${cpu.specs.maxMemorySpeedMts} MT/s. It will start at the slower speed until ` +
        `you enable ${kit.specs.profileType} in the BIOS — a single setting, but one nobody ` +
        `tells first-time builders about.`,
      parts: [kit.partId, cpu.partId],
      fixes: [],
    };
  },
};

const MEM_4DIMM_HIGH_SPEED: Rule = {
  id: "MEM_4DIMM_HIGH_SPEED",
  severity: "WARNING",
  requires: ["memory"],
  reads: [
    { category: "memory", field: "moduleCount" },
    { category: "memory", field: "speedMts" },
    { category: "memory", field: "type" },
  ],
  evaluate: (build) => {
    const modules = build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
    const fastest = build.memory.reduce(
      (max, k) => (k.specs.speedMts > max.specs.speedMts ? k : max),
      build.memory[0]!,
    );
    if (modules < 4) return null;
    if (fastest.specs.type !== "DDR5" || fastest.specs.speedMts <= 5600) return null;
    return {
      title: "Four sticks of fast memory often won't run at their rated speed",
      detail:
        `You have ${modules} sticks rated ${fastest.specs.speedMts} MT/s. With all four slots ` +
        `filled, DDR5 commonly refuses to run above about 5600 MT/s regardless of the rating — ` +
        `an electrical limit, not a fault. Two larger sticks usually perform better than four smaller ones.`,
      parts: build.memory.map((k) => k.partId),
      fixes: [{
        kind: "swap", category: "memory",
        description: "Use a 2-stick kit of the same total capacity",
        constraints: { moduleCount: { lte: 2 } },
      }],
    };
  },
};

export const ELECTRICAL_RULES: Rule[] = [
  CPU_BOARD_FIRMWARE_SUPPORT, MEMORY_MODULE_CLASS, FRONT_IO_ELECTRICAL_MATCH,
  GPU_POWER_CABLE_CLEARANCE, COOLER_TDP_INSUFFICIENT,
  MEM_SPEED_UNSUPPORTED, MEM_4DIMM_HIGH_SPEED,
];
```

`versionAtLeast` compares numerically per segment on purpose. String comparison puts `"2.10"` before `"2.9"`, which would silently pass a board whose BIOS is too old — a no-POST failure reported as compatible.

- [x] **Step 4: Update fixtures for the new fields**

Add to `aMotherboard`: `cpuSupport: [{ cpuMpn: "CPU-MPN", minBiosVersion: "1.20" }], shippedBiosVersion: "2.10"`.
Add to `aCpu`: `supportedModuleClasses: ["UDIMM", "CUDIMM"]`. Its `mpn` comes from the `verified()` helper as `CPU-MPN` — **not** a spec field.
Add to `aMemory`: `moduleClass: "UDIMM"`.
Add to `aCase`: `lightingConnector: "argb_5v", sidePanelClearanceMm: 45`.

**`aBuild()` must still produce zero findings.**

> **Correction, found while implementing.** This step originally said to exempt
> `MEM_SPEED_UNSUPPORTED` and "update the Task 3 baseline test to expect exactly
> that one INFO-level finding rather than none". Three things are wrong with it:
>
> 1. **It weakens a test to make a change pass**, which AGENTS.md §2 prohibits
>    outright. Task 3 states the contract plainly — the moment a new rule fires
>    on `aBuild()`, either the rule or the fixture is wrong.
> 2. **The severity is wrong anyway.** `MEM_SPEED_UNSUPPORTED` is a WARNING,
>    not INFO, so the exemption as written would not have matched what fires.
> 3. **It is the fixture that is wrong, not the rule.** A 6000 MT/s kit on a
>    5600 MT/s CPU is realistic in the market, but the fixture's job is to be a
>    clean control, not a representative sample. Every rule test works by
>    breaking exactly one thing; a baseline carrying a permanent warning means
>    every future test — and Task 12's golden corpus — has to remember to filter
>    it out.
>
> `aMemory` therefore defaults to **5600 MT/s**, the CPU fixture's official
> speed, and the tests that want a faster kit pass `speedMts` explicitly. That
> keeps the baseline clean and makes each memory-speed case state its own
> premise instead of inheriting it.
>
> Two other fixture defaults also had to move for this task's cases to mean what
> they say: `sidePanelClearanceMm` 25 → **45** (25 is below the 35mm bend
> threshold, so the "roomy case" case would have fired), and the board's
> `cpuSupport`/`shippedBiosVersion` to **1.20**/**2.10** as this step specifies —
> the P1 fixture had 1.0/1.0, against which the "shipped BIOS too old" case
> compares 1.00 to 1.0 and is *equal*, so it could not fire.
>
> All six spec fields this task lists as P1 amendments already exist — P1 built
> them. No schema change was needed.

- [x] **Step 5: Register the rules**

```ts
export const ALL_RULES: Rule[] = [
  ...PLATFORM_RULES, ...CLEARANCE_RULES, ...POWER_RULES,
  ...STORAGE_RULES, ...ELECTRICAL_RULES,
];
```

- [x] **Step 6: Run the tests**

```bash
pnpm lint && pnpm typecheck && pnpm test
```
Expected: PASS.

- [x] **Step 7: Commit**

```bash
git add packages/engine/src/rules
git commit -m "feat(engine): add firmware, memory-class and electrical rules"
```

---

## Task 10: Case layout feasibility

**Files:**
- Create: `packages/engine/src/layout.ts`
- Create: `packages/engine/src/rules/layout.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/layout.test.ts`, `packages/engine/src/rules/layout.test.ts`

**Interfaces:**
- Consumes: `Build`, `Rule`, fixtures
- Produces:
  - `type Assignment = { radiatorMount, frontFansUsable, gpuLengthLimitMm, drivesInCages }`
  - `type Feasibility = { ok: true; assignment: Assignment } | { ok: false; conflicts: Conflict[] }`
  - `solveLayout(build): Feasibility`
  - `LAYOUT_RULES: Rule[]` — `CASE_LAYOUT_FEASIBILITY` (BLOCKER), `RADIATOR_VRM_CONFLICT` (WARNING)

### Why this exists

**Every other rule in this engine checks one constraint in isolation, and physical space does not work that way.** A 340mm GPU passes `CLEARANCE_GPU_LENGTH` against a 360mm limit. A 360mm radiator passes `RADIATOR_MOUNT_SUPPORT` because the case has a front mount. Two 3.5" drives pass `DRIVE_BAY_COUNT`. Each rule says yes. But the front radiator occupies the space the 340mm card needs, and the drive cage occupies what's left — so the build reports "all checks passed" and cannot be assembled.

Adversarial review named this **the single most likely way this engine gives a user a wrong verdict that costs them money.** It cannot be fixed by adding rules, because the fault is not in any one constraint. It needs an assignment pass.

`GPU_LENGTH_WITH_FANS` is a partial, hand-rolled version of this: it knows the front-fan case specifically. This task generalises it.

### Scope — deliberately constrained

This is **not** the full per-case-configuration model with named layouts and complete envelopes. That needs data no manufacturer publishes consistently, and PRD §11.4 forbids blocking on data we cannot verify.

| In scope | Out of scope |
|---|---|
| Which mount the radiator takes | Named per-case layout configurations |
| Whether front fans remain usable | 3D volumetric intersection |
| The GPU length limit that *actually* applies given the radiator's position | Cable routing space |
| Whether drive cages must be removed, and whether that loses required bays | Riser and vertical-mount geometry |
| Reporting the binding conflict when no assignment works | Per-fan-position airflow modelling |

- [x] **Step 1: Write the failing test for the solver**

`packages/engine/src/layout.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { solveLayout } from "./layout.js";
import { aBuild, aCase, aCooler, aGpu, aStorage } from "./testing/fixtures.js";

// Fixture case: top mount 240/280/360 @55mm, front mount 240/360 @60mm,
// maxGpuLengthMm 360, maxGpuLengthWithFrontFanMm 330, 2x 3.5" bays.
const sata35 = () => aStorage({ interface: "SATA III", formFactor: '3.5"' });
const aio = (size: number) =>
  aCooler({ type: "aio", radiatorSizeMm: size, radiatorThicknessMm: 27, fanThicknessMm: 25, heightMm: 0 });

describe("solveLayout", () => {
  it("prefers a top mount, leaving the front clear for a long card", () => {
    const result = solveLayout(aBuild({ cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.radiatorMount).toBe("top");
    expect(result.assignment.frontFansUsable).toBe(true);
    expect(result.assignment.gpuLengthLimitMm).toBe(360);
  });

  it("falls back to the front mount and tightens the GPU limit accordingly", () => {
    // 420 fits only the front in this fixture — force it by removing top support.
    const narrowTop = aCase({
      radiatorSupport: {
        top: { sizes: [240], maxThicknessMm: 55 },
        front: { sizes: [240, 360], maxThicknessMm: 60 },
      },
    });
    const result = solveLayout(aBuild({ case: narrowTop, cooler: aio(360), gpu: aGpu({ lengthMm: 320 }) }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.radiatorMount).toBe("front");
    expect(result.assignment.gpuLengthLimitMm).toBe(330);
  });

  // THE case this task exists for. Every individual rule passes.
  it("reports infeasible when the only radiator mount steals the GPU's space", () => {
    const frontOnly = aCase({
      radiatorSupport: { front: { sizes: [360], maxThicknessMm: 60 } },
    });
    const build = aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) });

    const result = solveLayout(build);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.kind).toBe("gpu_vs_radiator");
    expect(result.conflicts[0]?.detail).toContain("350");
    expect(result.conflicts[0]?.detail).toContain("330");
  });

  it("removes drive cages to make room, and says so", () => {
    const frontOnly = aCase({
      radiatorSupport: { front: { sizes: [360], maxThicknessMm: 60 } },
      cagesBlockFrontRadiator: true,
    });
    const result = solveLayout(aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 300 }), storage: [] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.drivesInCages).toBe(0);
  });

  it("reports infeasible when removing the cages loses bays the build needs", () => {
    const frontOnly = aCase({
      radiatorSupport: { front: { sizes: [360], maxThicknessMm: 60 } },
      cagesBlockFrontRadiator: true,
    });
    const build = aBuild({
      case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 300 }),
      storage: [sata35(), sata35()],
    });
    const result = solveLayout(build);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts.some((c) => c.kind === "drives_vs_radiator")).toBe(true);
  });

  it("is feasible with an air cooler and no radiator at all", () => {
    expect(solveLayout(aBuild()).ok).toBe(true);
  });

  it("is feasible for a partial build with no case yet", () => {
    expect(solveLayout({ memory: [], storage: [] }).ok).toBe(true);
  });

  it("is deterministic", () => {
    const build = aBuild({ cooler: aio(360) });
    expect(solveLayout(build)).toEqual(solveLayout(build));
  });
});
```

The third test is the whole point. Run it against the current engine and every individual rule passes — that build reports "all checks passed" today.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/layout.test.ts
```
Expected: FAIL — `Failed to resolve import "./layout.js"`.

- [x] **Step 3: Write the solver**

`packages/engine/src/layout.ts`:
```ts
import { bayCounts } from "./build.js";
import type { Build } from "./types.js";

export type MountPosition = "top" | "front" | "side" | "bottom" | "rear";

export interface Assignment {
  /** Where the radiator goes, or null when there is no radiator. */
  radiatorMount: MountPosition | null;
  /** Whether front fan positions remain available after the assignment. */
  frontFansUsable: boolean;
  /** The GPU length limit that actually applies given the assignment. */
  gpuLengthLimitMm: number;
  /** Drives that can stay in removable cages under this assignment. */
  drivesInCages: number;
}

export interface Conflict {
  kind: "gpu_vs_radiator" | "drives_vs_radiator" | "no_mount";
  detail: string;
}

export type Feasibility =
  | { ok: true; assignment: Assignment }
  | { ok: false; conflicts: Conflict[] };

/**
 * Mounts are tried in this order because it is the order that preserves the
 * most other options. A top-mounted radiator leaves the front clear; a
 * front-mounted one costs GPU length and possibly the drive cages.
 */
const MOUNT_PREFERENCE: MountPosition[] = ["top", "rear", "side", "bottom", "front"];

/**
 * Assigns space-competing components to actual case positions.
 *
 * Every other rule checks one constraint against one case maximum. Those
 * maxima are independent numbers and do not compose: a card, a radiator and
 * a drive cage can each satisfy their own limit while no single arrangement
 * fits all three. This function is the only place that composition is
 * checked.
 */
export function solveLayout(build: Build): Feasibility {
  const pcCase = build.case;
  if (pcCase === undefined) {
    return { ok: true, assignment: { radiatorMount: null, frontFansUsable: true, gpuLengthLimitMm: Number.POSITIVE_INFINITY, drivesInCages: 0 } };
  }

  const specs = pcCase.specs;
  const { large } = bayCounts(build);
  const gpuLength = build.gpu?.specs.lengthMm ?? 0;
  const cooler = build.cooler;

  const noRadiator: Assignment = {
    radiatorMount: null,
    frontFansUsable: true,
    gpuLengthLimitMm: specs.maxGpuLengthMm,
    drivesInCages: large,
  };

  if (cooler === undefined || cooler.specs.type !== "aio") {
    return { ok: true, assignment: noRadiator };
  }

  const size = cooler.specs.radiatorSizeMm;
  const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
  const conflicts: Conflict[] = [];

  const candidates = MOUNT_PREFERENCE.filter((position) => {
    const mount = specs.radiatorSupport[position];
    return mount !== undefined && mount.sizes.includes(size) && stack <= mount.maxThicknessMm;
  });

  if (candidates.length === 0) {
    return {
      ok: false,
      conflicts: [{
        kind: "no_mount",
        detail: `No mount in the ${pcCase.name} takes a ${size}mm radiator ${stack}mm thick.`,
      }],
    };
  }

  for (const position of candidates) {
    const front = position === "front";
    const gpuLimit = front ? specs.maxGpuLengthWithFrontFanMm : specs.maxGpuLengthMm;

    if (gpuLength > gpuLimit) {
      conflicts.push({
        kind: "gpu_vs_radiator",
        detail:
          `With the radiator at the ${position}, the ${pcCase.name} fits a card up to ` +
          `${gpuLimit}mm, but this one is ${gpuLength}mm.`,
      });
      continue;
    }

    // A front radiator usually needs the removable drive cages out.
    const cagesRemoved = front && specs.cagesBlockFrontRadiator;
    const cageCapacity = cagesRemoved ? 0 : specs.bays35;
    if (large > cageCapacity) {
      conflicts.push({
        kind: "drives_vs_radiator",
        detail:
          `Mounting the radiator at the ${position} means removing the drive cages, ` +
          `leaving room for ${cageCapacity} 3.5" drives — this build has ${large}.`,
      });
      continue;
    }

    return {
      ok: true,
      assignment: {
        radiatorMount: position,
        frontFansUsable: !front,
        gpuLengthLimitMm: gpuLimit,
        drivesInCages: cagesRemoved ? 0 : large,
      },
    };
  }

  return { ok: false, conflicts };
}
```

Two properties worth naming. The mount preference order is **fixed, not searched** — that keeps the function deterministic and its output explainable, which matters because P7 renders the assignment to the user. And a failed candidate records a conflict rather than returning immediately, so when nothing works the user sees *why each option failed*, not just that it did.

> **Corrections, found while implementing.**
>
> 1. **`radiatorSupport` is indexed as an object throughout** — `specs.radiatorSupport[position]`
>    in the solver and `{ top: {…}, front: {…} }` in both test files. It is a
>    relation array of `{ position, sizes, maxThicknessMm }` whose `sizes` are
>    strings. Fourth appearance of this same drift, after the fixtures, Task 6
>    and Task 7.
> 2. **⚠ Both rules under-declare `reads`.** They call `solveLayout`, which
>    touches **eleven** fields; `CASE_LAYOUT_FEASIBILITY` declares ten and omits
>    `cooler.type` — the field that decides whether there is a radiator at all —
>    and `RADIATOR_VRM_CONFLICT` declares three. Same transitive-read shape as
>    `estimateLoad` in Task 7, and the same fix: `LAYOUT_READS` is exported from
>    `layout.ts` beside the solver and both rules spread it. The Proxy-based
>    conformance test from the review fixes catches this class automatically now.
> 3. **Non-null assertions** in both rules and `build.memory[0]!`, as Tasks 5–9.
>
> **Step 6 is already done** — `case.cagesBlockFrontRadiator` exists in P1.
>
> **One test strengthened.** The plan checks the infeasible build with
> `evaluateRule`, which runs one rule, so it cannot actually demonstrate the
> claim the task is built on. The implemented version runs the **whole registry**
> and asserts exactly one BLOCKER, from `CASE_LAYOUT_FEASIBILITY`. That is the
> real evidence that no single-constraint rule catches it: the card is inside
> the case's stated maximum, the radiator has a mount taking its size and
> thickness, the drives fit their bays, and the machine still cannot be built.
>
> It asserts on BLOCKERs rather than on all findings because
> `GPU_LENGTH_WITH_FANS` does warn — it is the partial hand-rolled version of
> this check, and it degrades to "your front fans have to come out" rather than
> "these do not go together".

- [x] **Step 4: Write the failing rule test**

`packages/engine/src/rules/layout.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import { aBuild, aCase, aCooler, aGpu, aMemory } from "../testing/fixtures.js";
import type { Rule } from "../types.js";
import { LAYOUT_RULES } from "./layout.js";

function byId(id: string): Rule {
  const rule = LAYOUT_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const aio = (size: number) =>
  aCooler({ type: "aio", radiatorSizeMm: size, radiatorThicknessMm: 27, fanThicknessMm: 25, heightMm: 0 });

describe("CASE_LAYOUT_FEASIBILITY", () => {
  it("passes a build that has a valid arrangement", () => {
    expect(evaluateRule(aBuild({ cooler: aio(360) }), byId("CASE_LAYOUT_FEASIBILITY"))).toEqual([]);
  });

  it("blocks the build where every rule passes but nothing fits together", () => {
    const frontOnly = aCase({ radiatorSupport: { front: { sizes: [360], maxThicknessMm: 60 } } });
    const build = aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) });
    const [finding] = evaluateRule(build, byId("CASE_LAYOUT_FEASIBILITY"));
    expect(finding?.severity).toBe("BLOCKER");
    expect(finding?.detail).toContain("350");
  });

  it("stays silent when RADIATOR_MOUNT_SUPPORT owns the fault", () => {
    expect(byId("CASE_LAYOUT_FEASIBILITY").supersededBy).toContain("RADIATOR_MOUNT_SUPPORT");
  });

  it("runs only on a complete build", () => {
    expect(byId("CASE_LAYOUT_FEASIBILITY").phase).toBe("on_complete");
  });
});

describe("RADIATOR_VRM_CONFLICT", () => {
  it("warns when a top radiator meets tall memory", () => {
    const build = aBuild({ cooler: aio(360), memory: [aMemory({ heightMm: 48 })] });
    expect(evaluateRule(build, byId("RADIATOR_VRM_CONFLICT"))).toHaveLength(1);
  });

  it("is quiet with low-profile memory", () => {
    const build = aBuild({ cooler: aio(360), memory: [aMemory({ heightMm: 32 })] });
    expect(evaluateRule(build, byId("RADIATOR_VRM_CONFLICT"))).toEqual([]);
  });

  it("is quiet when the radiator is not on top", () => {
    const frontOnly = aCase({ radiatorSupport: { front: { sizes: [360], maxThicknessMm: 60 } } });
    const build = aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 300 }), memory: [aMemory({ heightMm: 48 })] });
    expect(evaluateRule(build, byId("RADIATOR_VRM_CONFLICT"))).toEqual([]);
  });
});
```

`RADIATOR_VRM_CONFLICT` is only answerable once the mount is known, which is why it lives here rather than in Task 6. It was deferred out of Task 9 for the same reason.

- [x] **Step 5: Write the rules**

`packages/engine/src/rules/layout.ts`:
```ts
import { solveLayout } from "../layout.js";
import type { Rule } from "../types.js";

const CASE_LAYOUT_FEASIBILITY: Rule = {
  id: "CASE_LAYOUT_FEASIBILITY",
  severity: "BLOCKER",
  requires: ["case"],
  phase: "on_complete",
  supersededBy: ["RADIATOR_MOUNT_SUPPORT", "CLEARANCE_GPU_LENGTH", "RADIATOR_THICKNESS"],
  reads: [
    { category: "case", field: "radiatorSupport" },
    { category: "case", field: "maxGpuLengthMm" },
    { category: "case", field: "maxGpuLengthWithFrontFanMm" },
    { category: "case", field: "bays35" },
    { category: "case", field: "cagesBlockFrontRadiator" },
    { category: "gpu", field: "lengthMm" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "cooler", field: "radiatorThicknessMm" },
    { category: "cooler", field: "fanThicknessMm" },
    { category: "storage", field: "formFactor" },
  ],
  evaluate: (build) => {
    const result = solveLayout(build);
    if (result.ok) return null;
    const pcCase = build.case!;
    return {
      title: "These parts each fit, but not all at the same time",
      detail:
        `Individually every part is within the ${pcCase.name}'s limits, but there is no ` +
        `arrangement that accommodates them together. ` +
        result.conflicts.map((c) => c.detail).join(" "),
      parts: [
        pcCase.partId,
        ...(build.gpu ? [build.gpu.partId] : []),
        ...(build.cooler ? [build.cooler.partId] : []),
      ],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a larger case" },
        { kind: "swap", category: "cooler", description: "Choose a smaller radiator, or an air cooler" },
        { kind: "swap", category: "gpu", description: "Choose a shorter graphics card" },
      ],
    };
  },
};

const RADIATOR_VRM_CONFLICT: Rule = {
  id: "RADIATOR_VRM_CONFLICT",
  severity: "WARNING",
  requires: ["cooler", "case", "memory"],
  reads: [
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "case", field: "radiatorSupport" },
    { category: "memory", field: "heightMm" },
  ],
  evaluate: (build) => {
    const result = solveLayout(build);
    if (!result.ok || result.assignment.radiatorMount !== "top") return null;

    const tallest = build.memory.reduce(
      (max, kit) => (kit.specs.heightMm > max.specs.heightMm ? kit : max),
      build.memory[0]!,
    );
    if (tallest.specs.heightMm <= 44) return null;

    return {
      title: "A top-mounted radiator may not clear your memory",
      detail:
        `The ${tallest.name} is ${tallest.specs.heightMm}mm tall. Top-mounted radiators ` +
        `overhang the memory slots on many boards, and tall heat spreaders can foul them. ` +
        `Low-profile memory avoids the problem entirely.`,
      parts: [tallest.partId, build.cooler!.partId],
      fixes: [{
        kind: "swap", category: "memory",
        description: "Choose memory under 44mm tall",
        constraints: { heightMm: { lte: 44 } },
      }],
    };
  },
};

export const LAYOUT_RULES: Rule[] = [CASE_LAYOUT_FEASIBILITY, RADIATOR_VRM_CONFLICT];
```

`CASE_LAYOUT_FEASIBILITY` is superseded by the three single-constraint rules on purpose. If the card simply doesn't fit the case at all, `CLEARANCE_GPU_LENGTH` gives the clearer message. This rule should speak only when each part is individually fine — which is exactly the case nothing else catches.

- [x] **Step 6: Add the required case field to P1**

`case.cagesBlockFrontRadiator` — `bool`, `blocker: true`. Add to P1's case definition, its coverage test, and PRD Appendix A.

Description for the tooltip: *"Whether the drive cages must be removed to fit a front radiator."*

- [x] **Step 7: Register and run**

```ts
export const ALL_RULES: Rule[] = [
  ...PLATFORM_RULES, ...CLEARANCE_RULES, ...POWER_RULES,
  ...STORAGE_RULES, ...ELECTRICAL_RULES, ...LAYOUT_RULES,
];
```

```bash
pnpm lint && pnpm typecheck && pnpm test
```
Expected: PASS.

- [x] **Step 8: Commit**

```bash
git add packages/engine/src
git commit -m "feat(engine): add case layout feasibility solver"
```

---

## Task 11: Advisory rules

**Files:**
- Create: `packages/engine/src/rules/advisory.ts`
- Modify: `packages/engine/src/rules/index.ts`
- Test: `packages/engine/src/rules/advisory.test.ts`

**Interfaces:**
- Consumes: `Rule`, `Build`, `estimateLoad`
- Produces: `ADVISORY_RULES: Rule[]` — 10 INFO, 2 OPTIMIZATION

These never block anything. They are the difference between a tool that validates and a tool that teaches — PRD §5.1's novice-first promise lives here. `MEM_ASYMMETRIC_POPULATION` is the replacement A5 owes for the deleted `MEM_CHANNEL_CONFIG` blocker.

- [x] **Step 1: Write the failing test**

`packages/engine/src/rules/advisory.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner.js";
import {
  aBuild, aCase, aCooler, aCpu, aGpu, aMemory, aMotherboard, aStorage,
} from "../testing/fixtures.js";
import type { Build, Rule } from "../types.js";
import { ADVISORY_RULES } from "./advisory.js";

function byId(id: string): Rule {
  const rule = ADVISORY_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  { rule: "MEM_ASYMMETRIC_POPULATION", name: "two sticks, dual channel", build: aBuild(), fires: false },
  { rule: "MEM_ASYMMETRIC_POPULATION", name: "three sticks on a dual-channel CPU",
    build: aBuild({ memory: [aMemory({ moduleCount: 3 })] }), fires: true },
  { rule: "MEM_ASYMMETRIC_POPULATION", name: "one stick is not asymmetric, just single-channel",
    build: aBuild({ memory: [aMemory({ moduleCount: 1 })] }), fires: false },

  { rule: "MEM_SINGLE_CHANNEL", name: "one stick",
    build: aBuild({ memory: [aMemory({ moduleCount: 1 })] }), fires: true },
  { rule: "MEM_SINGLE_CHANNEL", name: "two sticks", build: aBuild(), fires: false },

  { rule: "M2_GEN_DOWNGRADE", name: "gen 4 drive in a gen 5 slot", build: aBuild(), fires: false },
  { rule: "M2_GEN_DOWNGRADE", name: "gen 5 drive in a gen 4 slot",
    build: aBuild({
      storage: [aStorage({ interface: "PCIe 5.0 x4" })],
      motherboard: aMotherboard({
        m2Slots: [{ key: "M", lengths: ["2280"], protocols: ["nvme"], pcieGen: 4, laneSource: "cpu", sharedWith: [] }],
      }),
    }), fires: true },

  { rule: "GPU_GEN_DOWNGRADE", name: "gen 5 card in a gen 5 slot", build: aBuild(), fires: false },
  { rule: "GPU_GEN_DOWNGRADE", name: "gen 5 card in a gen 4 slot",
    build: aBuild({
      motherboard: aMotherboard({
        pcieSlots: [{ physical: "x16", electrical: 16, gen: 4, bifurcation: false }],
      }),
    }), fires: true },

  { rule: "CHIPSET_NO_CPU_OC", name: "unlocked CPU on B850", build: aBuild(), fires: false },
  { rule: "CHIPSET_NO_CPU_OC", name: "unlocked CPU on A620",
    build: aBuild({ motherboard: aMotherboard({ chipset: "A620" }) }), fires: true },
  { rule: "CHIPSET_NO_CPU_OC", name: "locked CPU on A620",
    build: aBuild({ cpu: aCpu({ unlocked: false }), motherboard: aMotherboard({ chipset: "A620" }) }), fires: false },

  { rule: "NO_WIFI", name: "board has Wi-Fi", build: aBuild(), fires: false },
  { rule: "NO_WIFI", name: "board has none",
    build: aBuild({ motherboard: aMotherboard({ wifiStandard: null }) }), fires: true },

  { rule: "INCLUDED_COOLER", name: "CPU ships without a cooler", build: aBuild(), fires: false },
  { rule: "INCLUDED_COOLER", name: "CPU ships with one and a separate cooler is chosen",
    build: aBuild({ cpu: aCpu({ includedCooler: true }) }), fires: true },

  { rule: "NO_INCLUDED_FANS", name: "case ships with three", build: aBuild(), fires: false },
  { rule: "NO_INCLUDED_FANS", name: "case ships with none",
    build: aBuild({ case: aCase({ includedFans: 0 }) }), fires: true },

  { rule: "CASE_AIRFLOW_RESTRICTED", name: "mesh front, hot build", build: aBuild(), fires: false },
  { rule: "CASE_AIRFLOW_RESTRICTED", name: "glass front, hot build",
    build: aBuild({ case: aCase({ sidePanelMaterial: "Tempered glass", frontPanelMaterial: "Tempered glass" }), gpu: aGpu({ tbpW: 400 }) }),
    fires: true },

  { rule: "CUSTOM_LOOP_UNVERIFIABLE", name: "air cooler", build: aBuild(), fires: false },
  { rule: "CUSTOM_LOOP_UNVERIFIABLE", name: "custom loop",
    build: aBuild({ cooler: aCooler({ type: "custom" }) }), fires: true },

  { rule: "STORAGE_UNDERSIZED", name: "2TB", build: aBuild(), fires: false },
  { rule: "STORAGE_UNDERSIZED", name: "256GB total",
    build: aBuild({ storage: [aStorage({ capacityGb: 256 })] }), fires: true },

  { rule: "UPGRADE_PATH_LIMITED", name: "current platform", build: aBuild(), fires: false },
  { rule: "UPGRADE_PATH_LIMITED", name: "end-of-life socket",
    build: aBuild({ cpu: aCpu({ socket: "AM4" }), motherboard: aMotherboard({ socket: "AM4" }) }), fires: true },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("advisory rule quality", () => {
  it("never emits BLOCKER or WARNING", () => {
    expect(ADVISORY_RULES.every((r) => r.severity === "INFO" || r.severity === "OPTIMIZATION")).toBe(true);
  });

  it("explains consequences in plain language, with no jargon in the title", () => {
    const jargon = /PCIe|VRM|DIMM|chipset|bifurcation|TDP/i;
    for (const rule of ADVISORY_RULES) {
      const build = aBuild({ memory: [aMemory({ moduleCount: 3 })], cooler: aCooler({ type: "custom" }) });
      for (const finding of evaluateRule(build, rule)) {
        expect(finding.title, `${rule.id} title uses jargon`).not.toMatch(jargon);
      }
    }
  });
});
```

That last test enforces PRD §9.3 mechanically: technical vocabulary belongs in `detail`, never in the headline a first-time builder reads first.

- [x] **Step 2: Run the test to verify it fails**

```bash
pnpm vitest run packages/engine/src/rules/advisory.test.ts
```
Expected: FAIL — `Failed to resolve import "./advisory.js"`.

- [x] **Step 3: Write the implementation**

`packages/engine/src/rules/advisory.ts`:
```ts
import { m2DriveCount } from "../build.js";
import { estimateLoad } from "../power.js";
import type { Build, Rule, RuleResult } from "../types.js";

/** Sockets no longer receiving new processors. Reviewed each generation. */
const EOL_SOCKETS = ["AM4", "LGA1700", "LGA1200"];
/** Chipsets that cannot overclock the processor. */
const NO_OC_CHIPSETS = ["A620", "A520", "B550", "H610", "H510", "B760", "H770"];

function totalModules(build: Build): number {
  return build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
}

function info(
  id: string,
  requires: Rule["requires"],
  reads: Rule["reads"],
  evaluate: (build: Build) => RuleResult | null,
  severity: Rule["severity"] = "INFO",
): Rule {
  return { id, severity, requires, reads, evaluate };
}

export const ADVISORY_RULES: Rule[] = [
  info("MEM_ASYMMETRIC_POPULATION", ["memory", "cpu"],
    [{ category: "memory", field: "moduleCount" }, { category: "cpu", field: "memoryChannels" }],
    (build) => {
      const modules = totalModules(build);
      const channels = build.cpu!.specs.memoryChannels;
      if (modules <= 1 || modules % channels === 0) return null;
      return {
        title: "Some of your memory will run slower than the rest",
        detail:
          `You have ${modules} sticks on a processor that works in groups of ${channels}. ` +
          `This works — it is not a fault — but the memory runs in a mixed mode and is a ` +
          `little slower than an even number of sticks would be.`,
        parts: build.memory.map((k) => k.partId),
        fixes: [{ kind: "swap", category: "memory", description: `Use ${channels} or ${channels * 2} sticks` }],
      };
    }),

  info("MEM_SINGLE_CHANNEL", ["memory", "cpu"],
    [{ category: "memory", field: "moduleCount" }, { category: "cpu", field: "memoryChannels" }],
    (build) => {
      if (totalModules(build) !== 1 || build.cpu!.specs.memoryChannels < 2) return null;
      return {
        title: "A second stick of memory would noticeably improve performance",
        detail:
          `With one stick, memory runs at half its potential speed. Two smaller sticks ` +
          `beat one large one — in games this is often worth 10–20% on its own.`,
        parts: build.memory.map((k) => k.partId),
        fixes: [{ kind: "swap", category: "memory", description: "Choose a 2-stick kit" }],
      };
    }),

  info("M2_GEN_DOWNGRADE", ["storage", "motherboard"],
    [{ category: "storage", field: "interface" }, { category: "motherboard", field: "m2Slots" }],
    (build) => {
      const slot = build.motherboard!.specs.m2Slots[0];
      const drive = build.storage.find((d) => d.specs.interface.startsWith("PCIe"));
      if (slot === undefined || drive === undefined) return null;
      const driveGen = Number(drive.specs.interface.match(/PCIe (\d)/)?.[1] ?? 0);
      if (driveGen <= slot.pcieGen) return null;
      return {
        title: "This drive will run slower than its advertised speed",
        detail:
          `The ${drive.name} is a newer generation than this motherboard's slot supports, ` +
          `so it runs at about half its rated speed. In everyday use the difference is ` +
          `almost impossible to notice — this only matters for large file transfers.`,
        parts: [drive.partId, build.motherboard!.partId],
        fixes: [],
      };
    }),

  info("GPU_GEN_DOWNGRADE", ["gpu", "motherboard"],
    [{ category: "gpu", field: "pcieInterface" }, { category: "motherboard", field: "pcieSlots" }],
    (build) => {
      const slot = build.motherboard!.specs.pcieSlots.find((s) => s.physical === "x16");
      const gpu = build.gpu!;
      const gpuGen = Number(gpu.specs.pcieInterface.match(/PCIe (\d)/)?.[1] ?? 0);
      if (slot === undefined || gpuGen <= slot.gen) return null;
      return {
        title: "This graphics card connects at a slower speed than it supports",
        detail:
          `The ${gpu.name} supports a newer connection than this motherboard offers. ` +
          `Real-world impact is typically 1–3% — not worth changing parts over.`,
        parts: [gpu.partId, build.motherboard!.partId],
        fixes: [],
      };
    }),

  info("CHIPSET_NO_CPU_OC", ["cpu", "motherboard"],
    [{ category: "cpu", field: "unlocked" }, { category: "motherboard", field: "chipset" }],
    (build) => {
      const cpu = build.cpu!;
      const mb = build.motherboard!;
      if (!cpu.specs.unlocked) return null;
      if (!NO_OC_CHIPSETS.some((c) => mb.specs.chipset.startsWith(c))) return null;
      return {
        title: "You're paying for overclocking you can't use",
        detail:
          `The ${cpu.name} can be overclocked, but the ${mb.name} doesn't support it. ` +
          `The build works perfectly — you just can't push the processor beyond its ` +
          `standard speeds. A locked processor would cost less for the same result.`,
        parts: [cpu.partId, mb.partId],
        fixes: [{ kind: "swap", category: "motherboard", description: "Choose a board that supports overclocking" }],
      };
    }),

  info("NO_WIFI", ["motherboard"], [{ category: "motherboard", field: "wifiStandard" }],
    (build) => {
      const mb = build.motherboard!;
      if (mb.specs.wifiStandard !== null) return null;
      return {
        title: "This motherboard has no Wi-Fi",
        detail: `The ${mb.name} needs a wired network connection. A USB adapter or PCIe card can add Wi-Fi later.`,
        parts: [mb.partId],
        fixes: [{ kind: "swap", category: "motherboard", description: "Choose a board with built-in Wi-Fi" }],
      };
    }),

  info("INCLUDED_COOLER", ["cpu", "cooler"],
    [{ category: "cpu", field: "includedCooler" }],
    (build) => {
      const cpu = build.cpu!;
      if (!cpu.specs.includedCooler) return null;
      return {
        title: "Your processor already comes with a cooler",
        detail:
          `The ${cpu.name} includes one in the box. The separate cooler you've chosen will ` +
          `be quieter and cooler, but it isn't required — this is money you could save.`,
        parts: [cpu.partId, build.cooler!.partId],
        fixes: [{ kind: "remove", category: "cooler", description: "Use the included cooler instead" }],
      };
    }),

  info("NO_INCLUDED_FANS", ["case"], [{ category: "case", field: "includedFans" }],
    (build) => {
      const pcCase = build.case!;
      if (pcCase.specs.includedFans > 0) return null;
      return {
        title: "This case doesn't come with any fans",
        detail: `The ${pcCase.name} ships empty. You'll need to buy at least two fans separately for airflow.`,
        parts: [pcCase.partId],
        fixes: [],
      };
    }),

  info("CASE_AIRFLOW_RESTRICTED", ["case", "gpu"],
    [{ category: "case", field: "frontPanelMaterial" }, { category: "gpu", field: "tbpW" }],
    (build) => {
      const pcCase = build.case!;
      if (pcCase.specs.frontPanelMaterial === "Mesh") return null;
      const { loadW } = estimateLoad(build);
      if (loadW < 400) return null;
      return {
        title: "This case may struggle to keep a powerful build cool",
        detail:
          `The ${pcCase.name} has a solid front panel, which restricts airflow, and this ` +
          `build produces around ${loadW}W of heat. Expect higher temperatures and louder ` +
          `fans than a mesh-front case would give.`,
        parts: [pcCase.partId],
        fixes: [{ kind: "swap", category: "case", description: "Choose a case with a mesh front panel" }],
      };
    }),

  info("CUSTOM_LOOP_UNVERIFIABLE", ["cooler"], [{ category: "cooler", field: "type" }],
    (build) => {
      const cooler = build.cooler!;
      if (cooler.specs.type !== "custom") return null;
      return {
        title: "We can't check custom water cooling for you",
        detail:
          `Custom loops are assembled from individual parts we don't track, so none of our ` +
          `cooling or clearance checks apply to this build. Everything else is still checked.`,
        parts: [cooler.partId],
        fixes: [],
      };
    }),

  info("STORAGE_UNDERSIZED", ["storage"], [{ category: "storage", field: "capacityGb" }],
    (build) => {
      const total = build.storage.reduce((n, d) => n + d.specs.capacityGb, 0);
      if (total >= 1000) return null;
      return {
        title: "This much storage fills up fast",
        detail:
          `${total}GB total. Windows and a few modern games take most of that — many single ` +
          `games are over 100GB now. 1TB is the practical minimum for a gaming PC.`,
        parts: build.storage.map((d) => d.partId),
        fixes: [{ kind: "swap", category: "storage", description: "Choose at least 1TB", constraints: { capacityGb: { gte: 1000 } } }],
      };
    }, "OPTIMIZATION"),

  info("UPGRADE_PATH_LIMITED", ["cpu", "motherboard"],
    [{ category: "cpu", field: "socket" }],
    (build) => {
      const cpu = build.cpu!;
      if (!EOL_SOCKETS.includes(cpu.specs.socket)) return null;
      return {
        title: "This platform won't get newer processors",
        detail:
          `${cpu.specs.socket} has been replaced, so upgrading the processor later means ` +
          `replacing the motherboard and memory too. That's fine if you don't plan to — ` +
          `these parts are often much better value now.`,
        parts: [cpu.partId, build.motherboard!.partId],
        fixes: [],
      };
    }, "OPTIMIZATION"),
];
```

`EOL_SOCKETS` and `NO_OC_CHIPSETS` are hardcoded lists that go stale. That is acceptable for INFO-severity rules and would not be for a BLOCKER — the cost of being wrong is a slightly-off hint, not a rejected build. Review them each hardware generation.

> **Corrections, found while implementing.**
>
> 1. **⚠ `CASE_AIRFLOW_RESTRICTED` calls `estimateLoad` and declares two fields.**
>    Eight undeclared reads, the same shape as Task 7 and Task 10. It spreads
>    `LOAD_ESTIMATE_READS` now.
> 2. **`M2_GEN_DOWNGRADE` compared against `m2Slots[0]`.** A drive does not
>    necessarily occupy the first slot — Task 8 exists because of that. Slot
>    assignment is not reachable from here, so it compares against the **best**
>    slot on the board instead, which is the conservative reading: it never
>    claims a downgrade the user could avoid by moving the drive. A first-slot
>    comparison would report a slowdown that does not exist.
> 3. **`key` instead of `slotKey`** in the m2Slots test fixture — fifth
>    appearance of that drift.
> 4. **Non-null assertions** throughout.
>
> **Step 4 is already done** — `case.frontPanelMaterial` exists in P1 and the
> fixture already sets it.
>
> **The jargon test was rewritten.** As specified it builds one arbitrary build
> and loops every rule over it, so almost every rule returns no finding and the
> assertion body never executes — it passes without checking anything. It now
> runs each rule against the case table entry that actually makes it fire, so
> every title is really inspected.

- [x] **Step 4: Add the two case fields**

`case.frontPanelMaterial` — `enumOf(["Mesh","Tempered glass","Steel","Acrylic"])`, not a blocker field. Add to P1's case definition and PRD Appendix A. Add `frontPanelMaterial: "Mesh"` to `aCase`.

- [x] **Step 5: Register, run, commit**

```ts
export const ALL_RULES: Rule[] = [
  ...PLATFORM_RULES, ...CLEARANCE_RULES, ...POWER_RULES, ...STORAGE_RULES,
  ...ELECTRICAL_RULES, ...LAYOUT_RULES, ...ADVISORY_RULES,
];
```

```bash
pnpm lint && pnpm typecheck && pnpm test
git commit -m "feat(engine): add advisory rules"
```

---

## Task 12: Golden corpus, property tests, and bundle budget

**Files:**
- Create: `packages/engine/src/testing/corpus.ts`
- Test: `packages/engine/src/corpus.test.ts`, `packages/engine/src/properties.test.ts`, `packages/engine/src/size.test.ts`

**Interfaces:**
- Consumes: everything
- Produces: `CORPUS: CorpusCase[]`

This is the task that keeps the other eleven honest. Rules will be edited for years; the corpus is what proves an edit didn't break a neighbour.

- [x] **Step 1: Define the corpus format and write the runner test**

`packages/engine/src/testing/corpus.ts`:
```ts
import type { Build } from "../types.js";

export interface CorpusCase {
  name: string;
  /** Why this build is in the corpus — a real failure, not a synthetic one. */
  rationale: string;
  build: Build;
  /** Rule IDs that MUST fire. Exact set — extras are failures too. */
  expect: string[];
}

export const CORPUS: CorpusCase[] = [ /* 50 cases, see Step 3 */ ];
```

`packages/engine/src/corpus.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { evaluate } from "./runner.js";
import { CORPUS } from "./testing/corpus.js";

describe("golden corpus", () => {
  it("has at least 50 cases, half of them valid builds", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(50);
    expect(CORPUS.filter((c) => c.expect.length === 0).length).toBeGreaterThanOrEqual(25);
  });

  it.each(CORPUS)("$name", ({ build, expect: expected }) => {
    const actual = evaluate(build)
      .filter((f) => f.severity === "BLOCKER" || f.severity === "WARNING")
      .map((f) => f.ruleId)
      .sort();
    expect(actual).toEqual([...expected].sort());
  });

  it("produces no BLOCKER on any build marked valid", () => {
    for (const c of CORPUS.filter((c) => c.expect.length === 0)) {
      const blockers = evaluate(c.build).filter((f) => f.severity === "BLOCKER");
      expect(blockers, `${c.name} produced a false blocker`).toEqual([]);
    }
  });
});
```

Asserting the **exact set** rather than "contains" is deliberate. A rule that starts firing where it shouldn't is a false positive, and a `toContain` assertion would never catch it.

- [x] **Step 2: Run it to verify it fails**

```bash
pnpm vitest run packages/engine/src/corpus.test.ts
```
Expected: FAIL on the length assertion — the corpus is empty.

- [x] **Step 3: Build the 50 cases**

**25 valid builds** spanning: AM5 and LGA1851; ITX, mATX and ATX; air and AIO cooling; iGPU-only and discrete; single and multi-drive; budget through high-end.

**25 faulted builds**, one fault each, drawn from real failures rather than invented ones:

| Must include | Because |
|---|---|
| A build that only `CASE_LAYOUT_FEASIBILITY` catches | It is the whole reason Task 10 exists |
| Mixed M.2 lengths on a board with asymmetric slot support | Flagged in Task 8 — wrong slot assignment produces a wrong `M2_DISABLES_SATA` warning |
| A 2280 SATA drive in an NVMe-only slot | A15 |
| Three DIMMs on a dual-channel CPU, expecting **no** blocker | A5 — the regression guard for the deleted false blocker |
| A CPU-only partial build, expecting **no** findings | A3 |
| A build where the unverified part is second in a list | A1 — the confidence bug |
| Exact-fit boundaries: 170mm cooler in 170mm case, PSU at exactly estimated load | Off-by-one in a clearance rule is a false blocker |
| An SFX PSU in an ATX case, expecting **no** blocker | A10 |

Each case carries a `rationale`. A corpus case without a stated reason is a case nobody can safely change later.

- [x] **Step 4: Property tests**

`packages/engine/src/properties.test.ts`:
```ts
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluate } from "./runner.js";
import { ALL_RULES } from "./rules/index.js";
import { arbitraryBuild } from "./testing/arbitrary.js";

describe("engine properties", () => {
  it("never throws on any build", () => {
    fc.assert(fc.property(arbitraryBuild(), (build) => {
      expect(() => evaluate(build)).not.toThrow();
    }), { numRuns: 2000 });
  });

  it("never emits BLOCKER on a field below VERIFIED", () => {
    fc.assert(fc.property(arbitraryBuild({ confidence: "mixed" }), (build) => {
      for (const finding of evaluate(build)) {
        if (finding.severity !== "BLOCKER") continue;
        const rule = ALL_RULES.find((r) => r.id === finding.ruleId)!;
        for (const ref of rule.reads) {
          expect(confidenceOf(build, ref)).toBe("VERIFIED");
        }
      }
    }), { numRuns: 2000 });
  });

  it("is deterministic", () => {
    fc.assert(fc.property(arbitraryBuild(), (build) => {
      expect(evaluate(build)).toEqual(evaluate(build));
    }));
  });

  it("emits no findings for an empty build", () => {
    expect(evaluate({ memory: [], storage: [] })).toEqual([]);
  });
});
```

The second property is the one worth the effort. It tests the confidence invariant across thousands of generated builds rather than the handful a hand-written test covers — and it is exactly the invariant the A1 bug violated silently.

- [x] **Step 5: Declared-reads audit**

Every rule must declare every field it touches (AGENTS.md §4 invariant 4). Verify by proxy: build a `Build` whose `specs` objects are `Proxy` instances recording property access, run each rule, and compare the recorded set against `reads`.

```ts
it.each(ALL_RULES)("$id declares every field it reads", (rule) => {
  const { build, accessed } = recordingBuild();
  rule.evaluate(build);
  const declared = new Set(rule.reads.map((r) => `${r.category}.${r.field}`));
  for (const touched of accessed) {
    expect(declared.has(touched), `${rule.id} reads ${touched} without declaring it`).toBe(true);
  }
});
```

An undeclared read bypasses confidence gating entirely and fails silently. This test is the only thing that catches it.

- [x] **Step 6: Bundle budget**

```ts
it("stays under 15KB gzipped", async () => {
  const bundle = await build({ entryPoints: ["src/index.ts"], bundle: true, minify: true, write: false, format: "esm" });
  const gzipped = gzipSync(bundle.outputFiles[0].contents).length;
  expect(gzipped).toBeLessThan(15 * 1024);
});
```

The engine ships to the browser on the builder route, under a 250KB total budget (PRD §16.1). Measure it rather than assuming.

- [x] **Step 7: Full gate and commit**

```bash
pnpm lint && pnpm typecheck && pnpm test
git commit -m "test(engine): add golden corpus, property tests and bundle budget"
```

---

## Definition of Done

- [x] All 12 tasks committed
- [x] Every rule has pass, fail, and exact-boundary tests
- [x] Golden corpus green: 50+ cases, zero false blockers on the 25 valid builds
- [x] Property tests green at 2000 runs
- [x] Every rule's declared `reads` matches its actual accesses, verified by proxy
- [x] Zero runtime dependencies, verified by test
- [x] No `Date.now()`, `Math.random()`, or I/O anywhere in the package
- [x] Bundle under 15KB gzipped, measured
- [x] `docs/interfaces.md` matches the exports
- [x] Spec corrections written back to `docs/PRD.md`

---

## Notes for P3 and P5 — data findings from executing this plan

Building 51 rules against the P1 schema surfaced five things about the **data**
that are cheaper to fix before P3 ingests 2,000 parts than after.

**1. Provenance records confidence but not sourcing.** A field is `VERIFIED`
with no record of *when* or *against what*. That makes verification
unrepeatable: every catalog refresh is a full re-verification rather than a
targeted one, and P3's own estimate is 15–20 days of human time. Add
`verifiedAt` and `sourceUrl` to the per-field confidence record in P3's
`part_field_confidence` model. This is a P3 schema decision, not a P1 spec
field.

**2. Anything a rule *filters or counts* must be a `relation`, never `json`.**
Four times in this plan, code treated a relation array as a keyed object.
Three failed to compile. The fourth — `psuHas` casting `psu.connectors` to
`Record<string, number>` — compiled fine and would have returned `undefined`
for every lookup at runtime, coalesced to zero, and fired every
connector-counting rule on every build.

The distinction that matters is **variable-length and filtered** versus
**fixed and named**:

| Shape | Kind | Why |
|---|---|---|
| `psu.connectors`, `gpu.powerConnectors`, `case.radiatorSupport`, `motherboard.m2Slots` | `relation` | Rules filter by type or position and sum counts, and the vocabulary is open — new connector standards and mount positions appear |
| `motherboard.internalHeaders`, `case.frontIo` | `json` | Rules read named subfields (`.fan`, `.argb`, `.usbC`), never filter. The field set is closed and the `json()` Zod schema validates it at ingestion |

> **Correction, 2026-08-03.** An earlier revision of this note claimed
> `internalHeaders` and `frontIo` were "on the wrong side of this line" and
> should be converted. That was wrong, and checking the call sites is what
> showed it: every access is a named subfield read, not a filter. Converting
> them would add a join per board to fetch six fixed integers, and would remove
> no failure mode — the `psuHas` bug came from code assuming the wrong shape for
> a genuinely variable-length list, which these are not. The rule stands; its
> application to those two fields did not.

**3. Numeric enums were stored as strings — ✅ fixed.** `case.radiatorSupport.sizes`
and `motherboard.supportedSpeedsMts` were `textArray`, so every comparison
needed `String()` or `Number()` at the call site, and that caused two defects
here. A `numericArray` field kind now maps to a native Postgres `integer[]`,
faceted as a range rather than a checkbox list. Done on `spec/numeric-array-fields`.

Worth noting how the conversion went, because it is the argument for doing the
remaining schema work before P3 seeds: changing the two field declarations
produced **eight type errors pointing at exactly the coercion sites**, and every
one was mechanical. After ingestion the same change is a data migration.

**4. `reads` is a machine-readable verification priority list.** All 51 rules
now declare every field they touch, so the set of fields that can produce a
BLOCKER is derivable rather than guessed. P3 should feed that into the review
queue and verify blocker-relevant fields on popular parts first — the
prioritisation the plan index asks for already exists as a byproduct.

**5. "Unknown" must be structurally distinct from zero at ingestion.**
`sidePanelClearanceMm: null` correctly silences `GPU_POWER_CABLE_CLEARANCE`, and
`shippedBiosVersion: null` correctly downgrades `CPU_BOARD_FIRMWARE_SUPPORT`.
Nothing stops a scraper writing `0` where it means "not published" — which
would turn a silent rule into a confident false warning. P4's adapter contract
needs to make that impossible, not merely discouraged.

**For P5:** the engine is domain-shaped but not PC-shaped. `Build`, `Rule`,
`reads`, confidence gating, `supersededBy` and the layout composition pass are
a constraint engine over provenance-tagged specs. Nothing in that structure
assumes computer parts.
