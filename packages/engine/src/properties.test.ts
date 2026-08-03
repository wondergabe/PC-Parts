import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { confidenceOf } from "./build";
import { ALL_RULES } from "./rules/index";
import { evaluate } from "./runner";
import { CORPUS } from "./testing/corpus";
import {
  aBuild,
  aCase,
  aCooler,
  aCpu,
  aGpu,
  aMemory,
  aMotherboard,
  aPsu,
  aStorage,
} from "./testing/fixtures";
import { declaredReads, recordReads } from "./testing/reads";
import type { Build, Confidence, FieldRef, PartOf } from "./types";

/**
 * Whether the category a read refers to is actually in the build.
 *
 * Both confidence properties below must exclude absent categories.
 * `confidenceOf` reports INFERRED for an absent part — the right conservative
 * default in isolation, and meaningless as a statement about a verdict that
 * never consulted it. Omitting this filter is precisely the confusion that
 * produced the absent-parts gating bug.
 */
function isPresent(build: Build, ref: FieldRef): boolean {
  const slot = (build as unknown as Record<string, unknown>)[ref.category];
  return Array.isArray(slot) ? slot.length > 0 : slot !== undefined;
}

/**
 * Generators live in this test file rather than in `testing/`, because
 * `purity.test.ts` scans every non-test source file for runtime imports and
 * `fast-check` is one. Moving them here keeps that guard strict — it is what
 * protects the browser bundle — instead of carving out an exception it cannot
 * verify.
 *
 * They are built from the same factories the corpus uses rather than from raw
 * random objects: a build of nonsense fields would exercise the rules' error
 * handling rather than their logic, and the properties worth checking are
 * about plausible builds with parts missing or provenance degraded.
 */
function degrade<S extends object>(
  part: PartOf<S>,
  fields: string[],
  level: Confidence,
): PartOf<S> {
  const confidence = { ...part.confidence } as Record<string, Confidence>;
  for (const field of fields) confidence[field] = level;
  return { ...part, confidence: confidence as PartOf<S>["confidence"] };
}

const CONFIDENCE_LEVELS: Confidence[] = ["VERIFIED", "EXTRACTED", "INFERRED"];

/** Which slots are filled, so partial builds get exercised as much as complete ones. */
const presence = fc.record({
  cpu: fc.boolean(),
  cooler: fc.boolean(),
  motherboard: fc.boolean(),
  gpu: fc.boolean(),
  psu: fc.boolean(),
  pcCase: fc.boolean(),
  memoryCount: fc.integer({ min: 0, max: 3 }),
  storageCount: fc.integer({ min: 0, max: 4 }),
});

const dimensions = fc.record({
  coolerHeight: fc.integer({ min: 20, max: 220 }),
  coolerType: fc.constantFrom("air" as const, "aio" as const, "custom" as const),
  radiatorSize: fc.constantFrom(0, 120, 240, 280, 360, 420),
  gpuLength: fc.integer({ min: 120, max: 450 }),
  gpuSlots: fc.integer({ min: 1, max: 5 }),
  psuWattage: fc.integer({ min: 300, max: 1600 }),
  memoryModules: fc.integer({ min: 1, max: 4 }),
  memoryHeight: fc.integer({ min: 20, max: 60 }),
  driveForm: fc.constantFrom("2280", "2260", "22110", '2.5"', '3.5"'),
});

interface ArbitraryOptions {
  /** "mixed" degrades some fields below VERIFIED, to exercise the gate. */
  confidence?: "verified" | "mixed";
}

function arbitraryBuild(options: ArbitraryOptions = {}): fc.Arbitrary<Build> {
  const mixed = options.confidence === "mixed";

  return fc
    .tuple(
      presence,
      dimensions,
      fc.constantFrom(...CONFIDENCE_LEVELS),
      fc.constantFrom("socket", "heightMm", "lengthMm", "wattage", "formFactor", "pptW"),
    )
    .map(([slots, dims, level, field]) => {
      const at = <S extends object>(part: PartOf<S>): PartOf<S> =>
        mixed ? degrade(part, [field], level) : part;

      const build: Build = {
        cpu: slots.cpu ? at(aCpu()) : undefined,
        cooler: slots.cooler
          ? at(
              aCooler({
                type: dims.coolerType,
                heightMm: dims.coolerHeight,
                radiatorSizeMm: dims.radiatorSize,
              }),
            )
          : undefined,
        motherboard: slots.motherboard ? at(aMotherboard()) : undefined,
        gpu: slots.gpu
          ? at(aGpu({ lengthMm: dims.gpuLength, slotWidth: dims.gpuSlots }))
          : undefined,
        psu: slots.psu ? at(aPsu({ wattage: dims.psuWattage })) : undefined,
        case: slots.pcCase ? at(aCase()) : undefined,
        memory: Array.from({ length: slots.memoryCount }, () =>
          at(aMemory({ moduleCount: dims.memoryModules, heightMm: dims.memoryHeight })),
        ),
        storage: Array.from({ length: slots.storageCount }, () =>
          at(aStorage({ formFactor: dims.driveForm })),
        ),
      };
      return build;
    });
}

/** A complete build with every slot filled, for properties that need one. */
function arbitraryCompleteBuild(): fc.Arbitrary<Build> {
  return dimensions.map((dims) =>
    aBuild({
      cooler: aCooler({
        type: dims.coolerType,
        heightMm: dims.coolerHeight,
        radiatorSizeMm: dims.radiatorSize,
      }),
      gpu: aGpu({ lengthMm: dims.gpuLength, slotWidth: dims.gpuSlots }),
      psu: aPsu({ wattage: dims.psuWattage }),
      memory: [aMemory({ moduleCount: dims.memoryModules, heightMm: dims.memoryHeight })],
      storage: [aStorage({ formFactor: dims.driveForm })],
    }),
  );
}

describe("engine properties", () => {
  it("never throws on any build", () => {
    fc.assert(
      fc.property(arbitraryBuild(), (build) => {
        expect(() => evaluate(build)).not.toThrow();
      }),
      { numRuns: 2000 },
    );
  });

  /**
   * The invariant worth the effort, and the one A1 violated silently.
   *
   * Checked across thousands of generated builds rather than the handful a
   * hand-written test covers: a BLOCKER may only stand when every field the
   * rule reads *and that is actually present* is VERIFIED. Absent categories
   * are excluded because an absent part contributes nothing to the predicate —
   * counting it was the bug that suppressed blocking verdicts for the whole
   * time a user is choosing parts.
   */
  it("never emits BLOCKER on a present field below VERIFIED", () => {
    fc.assert(
      fc.property(arbitraryBuild({ confidence: "mixed" }), (build) => {
        for (const finding of evaluate(build)) {
          if (finding.severity !== "BLOCKER") continue;
          const rule = ALL_RULES.find((r) => r.id === finding.ruleId);
          expect(rule, `${finding.ruleId} is not registered`).toBeDefined();
          for (const ref of rule?.reads ?? []) {
            if (!isPresent(build, ref)) continue;
            expect(
              confidenceOf(build, ref),
              `${finding.ruleId} blocked on ${ref.category}.${ref.field}`,
            ).toBe("VERIFIED");
          }
        }
      }),
      { numRuns: 2000 },
    );
  });

  /** AGENTS.md section 4 invariant 2: INFERRED never produces above INFO. */
  it("never emits above INFO when a present field it reads is INFERRED", () => {
    fc.assert(
      fc.property(arbitraryBuild({ confidence: "mixed" }), (build) => {
        for (const finding of evaluate(build)) {
          if (finding.severity !== "BLOCKER" && finding.severity !== "WARNING") continue;
          const rule = ALL_RULES.find((r) => r.id === finding.ruleId);
          for (const ref of rule?.reads ?? []) {
            if (!isPresent(build, ref)) continue;
            expect(
              confidenceOf(build, ref),
              `${finding.ruleId} emitted ${finding.severity} on inferred ${ref.category}.${ref.field}`,
            ).not.toBe("INFERRED");
          }
        }
      }),
      { numRuns: 2000 },
    );
  });

  it("is deterministic", () => {
    fc.assert(
      fc.property(arbitraryBuild(), (build) => {
        expect(evaluate(build)).toEqual(evaluate(build));
      }),
    );
  });

  it("does not mutate the build it is given", () => {
    fc.assert(
      fc.property(arbitraryCompleteBuild(), (build) => {
        const before = JSON.stringify(build);
        evaluate(build);
        expect(JSON.stringify(build)).toBe(before);
      }),
    );
  });

  it("orders findings by severity, always", () => {
    const rank = { BLOCKER: 0, WARNING: 1, INFO: 2, OPTIMIZATION: 3 };
    fc.assert(
      fc.property(arbitraryCompleteBuild(), (build) => {
        const severities = evaluate(build).map((f) => rank[f.severity]);
        for (let i = 1; i < severities.length; i += 1) {
          expect((severities[i] ?? 0) >= (severities[i - 1] ?? 0)).toBe(true);
        }
      }),
    );
  });

  it("emits no findings for an empty build", () => {
    expect(evaluate({ memory: [], storage: [] })).toEqual([]);
  });
});

/**
 * Every registered rule must declare every field it reads. The per-file tests
 * check this against each rule's own case table; this sweep catches a rule
 * added to the registry with no test file of its own.
 */
describe("registry-wide reads audit", () => {
  /**
   * The real gate: every registered rule, observed against every corpus build.
   *
   * The per-file tests check each rule against its own case table, which means
   * a rule added to the registry without a test file of its own is unchecked.
   * This closes that hole — it needs no per-rule bookkeeping, so it cannot fall
   * out of date, and it catches transitive reads through helpers because the
   * Proxy records whatever the predicate actually touches.
   */
  it("no rule reads a field it has not declared, across the whole corpus", () => {
    for (const rule of ALL_RULES) {
      const declared = new Set(declaredReads(rule));
      for (const testCase of CORPUS) {
        for (const read of recordReads(rule, testCase.build)) {
          expect(
            declared.has(read),
            `${rule.id} reads ${read} without declaring it (case: ${testCase.name})`,
          ).toBe(true);
        }
      }
    }
  });

  it("every rule declares at least one read", () => {
    // A rule with no `reads` cannot be gated at all, which is the failure mode
    // AGENTS.md section 4 calls highest-severity.
    for (const rule of ALL_RULES) {
      expect(rule.reads.length, `${rule.id} declares no reads`).toBeGreaterThan(0);
    }
  });

  it("has no duplicate rule ids", () => {
    const ids = ALL_RULES.map((r) => r.id);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it("declares no duplicate field refs within a rule", () => {
    for (const rule of ALL_RULES) {
      const refs = rule.reads.map((r) => `${r.category}.${r.field}`);
      expect(refs.length, `${rule.id} declares a field twice`).toBe(new Set(refs).size);
    }
  });

  it("names only rules that exist in every supersededBy", () => {
    const ids = new Set(ALL_RULES.map((r) => r.id));
    for (const rule of ALL_RULES) {
      for (const id of rule.supersededBy ?? []) {
        expect(ids.has(id), `${rule.id} is superseded by unknown rule ${id}`).toBe(true);
      }
    }
  });
});
