import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import { aBuild, aCase, aCooler, aGpu, aMemory, aMotherboard, aPsu } from "../testing/fixtures";
import type { Build, Rule } from "../types";
import { CLEARANCE_RULES } from "./clearance";

function byId(id: string): Rule {
  const rule = CLEARANCE_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // FORM_FACTOR_MB_CASE
  { rule: "FORM_FACTOR_MB_CASE", name: "ATX board in an ATX case", build: aBuild(), fires: false },
  {
    rule: "FORM_FACTOR_MB_CASE",
    name: "E-ATX board in an ATX case",
    build: aBuild({ motherboard: aMotherboard({ formFactor: "E-ATX" }) }),
    fires: true,
  },

  // MB_DIMENSIONS_CASE — boundary
  { rule: "MB_DIMENSIONS_CASE", name: "exactly the maximum width", build: aBuild(), fires: false },
  {
    rule: "MB_DIMENSIONS_CASE",
    name: "1mm too wide",
    build: aBuild({ motherboard: aMotherboard({ dimensionsMm: { width: 245, depth: 305 } }) }),
    fires: true,
  },

  // CLEARANCE_GPU_LENGTH — boundary
  {
    rule: "CLEARANCE_GPU_LENGTH",
    name: "exact fit",
    build: aBuild({ gpu: aGpu({ lengthMm: 360 }) }),
    fires: false,
  },
  {
    rule: "CLEARANCE_GPU_LENGTH",
    name: "1mm too long",
    build: aBuild({ gpu: aGpu({ lengthMm: 361 }) }),
    fires: true,
  },

  // GPU_LENGTH_WITH_FANS — the band between the two case limits
  {
    rule: "GPU_LENGTH_WITH_FANS",
    name: "fits even with front fans",
    build: aBuild({ gpu: aGpu({ lengthMm: 330 }) }),
    fires: false,
  },
  {
    rule: "GPU_LENGTH_WITH_FANS",
    name: "fits only without front fans",
    build: aBuild({ gpu: aGpu({ lengthMm: 340 }) }),
    fires: true,
  },
  {
    rule: "GPU_LENGTH_WITH_FANS",
    name: "silent when it doesn't fit at all",
    build: aBuild({ gpu: aGpu({ lengthMm: 400 }) }),
    fires: false,
  },

  // CLEARANCE_GPU_SLOTS — boundary
  {
    rule: "CLEARANCE_GPU_SLOTS",
    name: "exact slot fit",
    build: aBuild({ gpu: aGpu({ slotWidth: 4 }) }),
    fires: false,
  },
  {
    rule: "CLEARANCE_GPU_SLOTS",
    name: "one slot too thick",
    build: aBuild({ gpu: aGpu({ slotWidth: 5 }) }),
    fires: true,
  },

  // CLEARANCE_COOLER_HEIGHT — boundary
  {
    rule: "CLEARANCE_COOLER_HEIGHT",
    name: "exact fit",
    build: aBuild({ cooler: aCooler({ heightMm: 170 }) }),
    fires: false,
  },
  {
    rule: "CLEARANCE_COOLER_HEIGHT",
    name: "1mm too tall",
    build: aBuild({ cooler: aCooler({ heightMm: 171 }) }),
    fires: true,
  },
  {
    rule: "CLEARANCE_COOLER_HEIGHT",
    name: "ignores AIO coolers",
    build: aBuild({ cooler: aCooler({ type: "aio", heightMm: 400, radiatorSizeMm: 360 }) }),
    fires: false,
  },

  // RADIATOR_MOUNT_SUPPORT
  {
    rule: "RADIATOR_MOUNT_SUPPORT",
    name: "360mm radiator in a case that mounts one",
    build: aBuild({
      cooler: aCooler({ type: "aio", radiatorSizeMm: 360, radiatorThicknessMm: 27 }),
    }),
    fires: false,
  },
  {
    rule: "RADIATOR_MOUNT_SUPPORT",
    name: "420mm radiator with no compatible mount",
    build: aBuild({
      cooler: aCooler({ type: "aio", radiatorSizeMm: 420, radiatorThicknessMm: 27 }),
    }),
    fires: true,
  },
  { rule: "RADIATOR_MOUNT_SUPPORT", name: "ignores air coolers", build: aBuild(), fires: false },

  // RADIATOR_THICKNESS — boundary: 27 + 25 = 52 fits a 60mm front mount
  {
    rule: "RADIATOR_THICKNESS",
    name: "radiator plus fans fit the thickest mount",
    build: aBuild({
      cooler: aCooler({
        type: "aio",
        radiatorSizeMm: 360,
        radiatorThicknessMm: 27,
        fanThicknessMm: 25,
      }),
    }),
    fires: false,
  },
  {
    rule: "RADIATOR_THICKNESS",
    name: "exactly fills the deepest mount",
    build: aBuild({
      cooler: aCooler({
        type: "aio",
        radiatorSizeMm: 360,
        radiatorThicknessMm: 35,
        fanThicknessMm: 25,
      }),
    }),
    fires: false,
  },
  {
    rule: "RADIATOR_THICKNESS",
    name: "1mm past the deepest mount",
    build: aBuild({
      cooler: aCooler({
        type: "aio",
        radiatorSizeMm: 360,
        radiatorThicknessMm: 36,
        fanThicknessMm: 25,
      }),
    }),
    fires: true,
  },

  // CLEARANCE_PSU_LENGTH — boundary
  {
    rule: "CLEARANCE_PSU_LENGTH",
    name: "exact fit",
    build: aBuild({ psu: aPsu({ lengthMm: 200 }) }),
    fires: false,
  },
  {
    rule: "CLEARANCE_PSU_LENGTH",
    name: "1mm too long",
    build: aBuild({ psu: aPsu({ lengthMm: 201 }) }),
    fires: true,
  },

  // PSU_FORM_FACTOR
  { rule: "PSU_FORM_FACTOR", name: "ATX PSU in an ATX case", build: aBuild(), fires: false },
  // A10. The plan's test asserted this fires. It must not: SFX and SFX-L
  // supplies ship with an ATX adapter bracket and mount in any ATX bay, so
  // blocking it is a false blocker on a build that assembles fine.
  {
    rule: "PSU_FORM_FACTOR",
    name: "SFX PSU in an ATX case — fits with the bundled bracket",
    build: aBuild({ psu: aPsu({ formFactor: "SFX" }) }),
    fires: false,
  },
  {
    rule: "PSU_FORM_FACTOR",
    name: "SFX-L PSU in an ATX case — same bracket",
    build: aBuild({ psu: aPsu({ formFactor: "SFX-L" }) }),
    fires: false,
  },
  // The genuinely impossible direction, which is what the rule exists for.
  {
    rule: "PSU_FORM_FACTOR",
    name: "full-size ATX PSU in an SFX-only case",
    build: aBuild({
      psu: aPsu({ formFactor: "ATX" }),
      case: aCase({ psuFormFactorSupport: ["SFX"] }),
    }),
    fires: true,
  },

  // MEM_MODULE_HEIGHT — boundary: cooler allows 44mm
  {
    rule: "MEM_MODULE_HEIGHT",
    name: "exact fit under the cooler",
    build: aBuild({ memory: [aMemory({ heightMm: 44 })] }),
    fires: false,
  },
  {
    rule: "MEM_MODULE_HEIGHT",
    name: "1mm too tall",
    build: aBuild({ memory: [aMemory({ heightMm: 45 })] }),
    fires: true,
  },
  {
    rule: "MEM_MODULE_HEIGHT",
    name: "ignores coolers with no overhang",
    build: aBuild({
      memory: [aMemory({ heightMm: 60 })],
      cooler: aCooler({ ramClearanceHeightLimitMm: null }),
    }),
    fires: false,
  },
  {
    rule: "MEM_MODULE_HEIGHT",
    name: "checks the tallest kit, not the first",
    build: aBuild({ memory: [aMemory({ heightMm: 34 }), aMemory({ heightMm: 50 })] }),
    fires: true,
  },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("clearance rule quality", () => {
  it("states both measurements and the shortfall", () => {
    const build = aBuild({ cooler: aCooler({ heightMm: 175 }) });
    const [finding] = evaluateRule(build, byId("CLEARANCE_COOLER_HEIGHT"));
    expect(finding?.detail).toContain("175mm");
    expect(finding?.detail).toContain("170mm");
    expect(finding?.detail).toContain("5mm");
  });

  it("gives every fix a numeric constraint P7 can query on", () => {
    const build = aBuild({ gpu: aGpu({ lengthMm: 400 }) });
    const [finding] = evaluateRule(build, byId("CLEARANCE_GPU_LENGTH"));
    expect(finding?.fixes.some((f) => f.constraints?.lengthMm?.lte === 360)).toBe(true);
  });

  it("marks GPU_LENGTH_WITH_FANS as a warning, not a blocker", () => {
    expect(byId("GPU_LENGTH_WITH_FANS").severity).toBe("WARNING");
  });

  // `dimensionsMm` is a json field holding { width, depth }. A numeric `lte`
  // against the object itself is not a query P7 can run, and it typechecks
  // only because `Fix["constraints"]` is a Record<string, …> — so nothing
  // catches it. Constraint keys address the scalar being compared, using a
  // dotted path where that scalar lives inside a json field.
  it("constrains the scalar it actually compared, not the enclosing json field", () => {
    const build = aBuild({
      motherboard: aMotherboard({ dimensionsMm: { width: 250, depth: 305 } }),
    });
    const [finding] = evaluateRule(build, byId("MB_DIMENSIONS_CASE"));
    expect(finding?.fixes[0]?.constraints).toEqual({ "dimensionsMm.width": { lte: 244 } });
  });

  // A8. Tower coolers let you raise the fan, trading memory clearance against
  // total height, so a strict comparison would block builds that assemble fine.
  it("marks MEM_MODULE_HEIGHT as a warning, not a blocker", () => {
    expect(byId("MEM_MODULE_HEIGHT").severity).toBe("WARNING");
  });

  it("covers every rule the task promises", () => {
    expect(CLEARANCE_RULES.map((r) => r.id).sort()).toEqual([
      "CLEARANCE_COOLER_HEIGHT",
      "CLEARANCE_GPU_LENGTH",
      "CLEARANCE_GPU_SLOTS",
      "CLEARANCE_PSU_LENGTH",
      "FORM_FACTOR_MB_CASE",
      "GPU_LENGTH_WITH_FANS",
      "MB_DIMENSIONS_CASE",
      "MEM_MODULE_HEIGHT",
      "PSU_FORM_FACTOR",
      "RADIATOR_MOUNT_SUPPORT",
      "RADIATOR_THICKNESS",
    ]);
  });

  // A9: with the GPU as the only expansion card in the MVP catalogue this
  // duplicated CLEARANCE_GPU_SLOTS, producing two findings for one fault.
  it("does not implement CASE_EXPANSION_SLOTS", () => {
    expect(CLEARANCE_RULES.map((r) => r.id)).not.toContain("CASE_EXPANSION_SLOTS");
  });

  it("offers at least one fix and names parts in every finding", () => {
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule));
      expect(finding?.fixes.length, `${rule} has no fix`).toBeGreaterThan(0);
      expect(finding?.parts.length, `${rule} names no parts`).toBeGreaterThan(0);
    }
  });
});

/**
 * AGENTS.md section 4 invariant 4. See the equivalent block in platform.test.ts
 * — an undeclared read bypasses confidence gating silently.
 */
describe("declared reads", () => {
  const EXPECTED: Record<string, string[]> = {
    FORM_FACTOR_MB_CASE: ["case.motherboardSupport", "motherboard.formFactor"],
    MB_DIMENSIONS_CASE: ["case.maxMotherboardWidthMm", "motherboard.dimensionsMm"],
    CLEARANCE_GPU_LENGTH: ["case.maxGpuLengthMm", "gpu.lengthMm"],
    GPU_LENGTH_WITH_FANS: [
      "case.maxGpuLengthMm",
      "case.maxGpuLengthWithFrontFanMm",
      "gpu.lengthMm",
    ],
    CLEARANCE_GPU_SLOTS: ["case.maxGpuThicknessSlots", "gpu.slotWidth"],
    CLEARANCE_COOLER_HEIGHT: ["case.maxCoolerHeightMm", "cooler.heightMm", "cooler.type"],
    RADIATOR_MOUNT_SUPPORT: ["case.radiatorSupport", "cooler.radiatorSizeMm", "cooler.type"],
    RADIATOR_THICKNESS: [
      "case.radiatorSupport",
      "cooler.fanThicknessMm",
      "cooler.radiatorSizeMm",
      "cooler.radiatorThicknessMm",
      "cooler.type",
    ],
    CLEARANCE_PSU_LENGTH: ["case.maxPsuLengthMm", "psu.lengthMm"],
    PSU_FORM_FACTOR: ["case.psuFormFactorSupport", "psu.formFactor"],
    MEM_MODULE_HEIGHT: ["cooler.ramClearanceHeightLimitMm", "memory.heightMm"],
  };

  for (const [id, expected] of Object.entries(EXPECTED)) {
    it(`${id} declares exactly the fields it reads`, () => {
      const actual = byId(id)
        .reads.map((r) => `${r.category}.${r.field}`)
        .sort();
      expect(actual).toEqual(expected);
    });
  }

  it("has an expectation for every registered rule", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(CLEARANCE_RULES.map((r) => r.id).sort());
  });
});

/**
 * One physical fault must produce one finding. Without suppression the user
 * sees two and has to work out they are the same problem (PRD section 9.3).
 */
describe("suppression", () => {
  it("GPU_LENGTH_WITH_FANS stays silent when the card does not fit at all", () => {
    const build = aBuild({ gpu: aGpu({ lengthMm: 400 }) });
    expect(byId("GPU_LENGTH_WITH_FANS").supersededBy).toContain("CLEARANCE_GPU_LENGTH");
    expect(evaluateRule(build, byId("GPU_LENGTH_WITH_FANS"))).toEqual([]);
  });

  it("RADIATOR_THICKNESS stays silent when no mount takes the radiator", () => {
    const build = aBuild({
      cooler: aCooler({
        type: "aio",
        radiatorSizeMm: 420,
        radiatorThicknessMm: 90,
        fanThicknessMm: 25,
      }),
    });
    expect(byId("RADIATOR_THICKNESS").supersededBy).toContain("RADIATOR_MOUNT_SUPPORT");
    expect(evaluateRule(build, byId("RADIATOR_THICKNESS"))).toEqual([]);
  });
});
