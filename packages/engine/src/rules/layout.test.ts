import type { PcCase } from "@anvil/schema";
import { describe, expect, it } from "vitest";
import { evaluate, evaluateRule } from "../runner";
import { aBuild, aCase, aCooler, aGpu, aMemory } from "../testing/fixtures";
import { declaredReads, observedReads } from "../testing/reads";
import type { Build, Rule } from "../types";
import { LAYOUT_RULES } from "./layout";

function byId(id: string): Rule {
  const rule = LAYOUT_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const aio = (size: number) =>
  aCooler({
    type: "aio",
    radiatorSizeMm: size,
    radiatorThicknessMm: 27,
    fanThicknessMm: 25,
    heightMm: 0,
  });

const frontOnlyMounts: PcCase["radiatorSupport"] = [
  { position: "front", sizes: ["360"], maxThicknessMm: 60 },
];

/** The build every individual rule passes and no arrangement satisfies. */
const infeasible = (): Build =>
  aBuild({
    case: aCase({ radiatorSupport: frontOnlyMounts }),
    cooler: aio(360),
    gpu: aGpu({ lengthMm: 350 }),
  });

describe("CASE_LAYOUT_FEASIBILITY", () => {
  it("passes a build that has a valid arrangement", () => {
    expect(evaluateRule(aBuild({ cooler: aio(360) }), byId("CASE_LAYOUT_FEASIBILITY"))).toEqual([]);
  });

  it("blocks the build where every rule passes but nothing fits together", () => {
    const [finding] = evaluateRule(infeasible(), byId("CASE_LAYOUT_FEASIBILITY"));
    expect(finding?.severity).toBe("BLOCKER");
    expect(finding?.detail).toContain("350");
  });

  // The claim this whole task rests on, checked against the entire registry
  // rather than one rule: no single-constraint rule catches that build. The
  // card is inside the case's stated maximum, the radiator has a mount that
  // takes its size and thickness, and the drives fit their bays. Every rule
  // says yes and the machine cannot be assembled.
  //
  // Asserted on BLOCKERs specifically because GPU_LENGTH_WITH_FANS does warn —
  // it is the partial, hand-rolled version of this check, and it degrades to
  // "your front fans have to come out" rather than "this does not go together".
  it("is the only rule that blocks that build", () => {
    const findings = evaluate(infeasible());
    const blockers = findings.filter((f) => f.severity === "BLOCKER").map((f) => f.ruleId);
    expect(blockers).toEqual(["CASE_LAYOUT_FEASIBILITY"]);
  });

  it("stays silent when RADIATOR_MOUNT_SUPPORT owns the fault", () => {
    expect(byId("CASE_LAYOUT_FEASIBILITY").supersededBy).toContain("RADIATOR_MOUNT_SUPPORT");
    // No mount takes a 420mm radiator, so the simpler rule speaks instead.
    const build = aBuild({ cooler: aio(420), gpu: aGpu({ lengthMm: 350 }) });
    expect(evaluateRule(build, byId("CASE_LAYOUT_FEASIBILITY"))).toEqual([]);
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
    const build = aBuild({
      case: aCase({ radiatorSupport: frontOnlyMounts }),
      cooler: aio(360),
      gpu: aGpu({ lengthMm: 300 }),
      memory: [aMemory({ heightMm: 48 })],
    });
    expect(evaluateRule(build, byId("RADIATOR_VRM_CONFLICT"))).toEqual([]);
  });

  it("checks the tallest kit, not the first", () => {
    const build = aBuild({
      cooler: aio(360),
      memory: [aMemory({ heightMm: 32 }), aMemory({ heightMm: 48 })],
    });
    expect(evaluateRule(build, byId("RADIATOR_VRM_CONFLICT"))).toHaveLength(1);
  });
});

/**
 * AGENTS.md section 4 invariant 4. Both rules call `solveLayout`, so both reach
 * every field in `LAYOUT_READS` regardless of what they appear to consult —
 * the same transitive read set that `estimateLoad` introduced in Task 7.
 */
describe("declared reads", () => {
  const builds: Build[] = [
    aBuild({ cooler: aio(360) }),
    infeasible(),
    aBuild({ cooler: aio(360), memory: [aMemory({ heightMm: 48 })] }),
    aBuild({
      case: aCase({ radiatorSupport: frontOnlyMounts }),
      cooler: aio(360),
      gpu: aGpu({ lengthMm: 300 }),
      memory: [aMemory({ heightMm: 48 })],
    }),
  ];

  for (const rule of LAYOUT_RULES) {
    it(`${rule.id} declares every field its predicate reads`, () => {
      const declared = declaredReads(rule);
      for (const read of observedReads(rule, builds)) {
        expect(declared, `${rule.id} reads ${read} without declaring it`).toContain(read);
      }
    });

    it(`${rule.id} declares nothing its predicate never reads`, () => {
      const observed = new Set(observedReads(rule, builds));
      const unread = declaredReads(rule).filter((field) => !observed.has(field));
      expect(unread, `${rule.id} declares fields it never reads`).toEqual([]);
    });
  }
});
