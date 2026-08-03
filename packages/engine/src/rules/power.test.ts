import { describe, expect, it } from "vitest";
import { LOAD_ESTIMATE_READS } from "../power";
import { evaluateRule } from "../runner";
import { aBuild, aGpu, aMotherboard, aPsu, aStorage } from "../testing/fixtures";
import type { Build, Rule } from "../types";
import { POWER_RULES } from "./power";

function byId(id: string): Rule {
  const rule = POWER_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

/** psu.connectors is a relation array of { type, count }, not an object map. */
const connectors = (counts: Record<string, number>) =>
  Object.entries(counts).map(([type, count]) => ({ type, count }) as never);

// Default build draws 487W on an 850W supply.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // PSU_WATTAGE_MIN — boundary at exactly the estimated load
  { rule: "PSU_WATTAGE_MIN", name: "ample wattage", build: aBuild(), fires: false },
  {
    rule: "PSU_WATTAGE_MIN",
    name: "exactly meets the load",
    build: aBuild({ psu: aPsu({ wattage: 487 }) }),
    fires: false,
  },
  {
    rule: "PSU_WATTAGE_MIN",
    name: "one watt short",
    build: aBuild({ psu: aPsu({ wattage: 486 }) }),
    fires: true,
  },

  // PSU_HEADROOM_LOW — fires between load and 1.25x (487 × 1.25 = 608.75)
  { rule: "PSU_HEADROOM_LOW", name: "comfortable headroom", build: aBuild(), fires: false },
  {
    rule: "PSU_HEADROOM_LOW",
    name: "meets load but under 25% spare",
    build: aBuild({ psu: aPsu({ wattage: 550 }) }),
    fires: true,
  },
  {
    rule: "PSU_HEADROOM_LOW",
    name: "silent when the supply is undersized",
    build: aBuild({ psu: aPsu({ wattage: 400 }) }),
    fires: false,
  },

  // PSU_OVERSIZED — 487 × 2.5 = 1217.5
  { rule: "PSU_OVERSIZED", name: "sensibly sized", build: aBuild(), fires: false },
  {
    rule: "PSU_OVERSIZED",
    name: "more than 2.5x the load",
    build: aBuild({ psu: aPsu({ wattage: 1300 }) }),
    fires: true,
  },

  // PSU_EPS_CONNECTORS
  { rule: "PSU_EPS_CONNECTORS", name: "enough CPU power cables", build: aBuild(), fires: false },
  {
    rule: "PSU_EPS_CONNECTORS",
    name: "board needs two, supply has one",
    build: aBuild({
      motherboard: aMotherboard({ epsConnectorsRequired: 2 }),
      psu: aPsu({
        connectors: connectors({ eps8: 1, pcie8: 2, "12v_2x6": 1, sata: 6, molex: 2 }),
      }),
    }),
    fires: true,
  },

  // PSU_PCIE_CONNECTORS
  {
    rule: "PSU_PCIE_CONNECTORS",
    name: "card uses 12V-2x6, no 8-pin needed",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "PSU_PCIE_CONNECTORS",
    name: "card needs three 8-pin, supply has two",
    build: aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 3 }] }) }),
    fires: true,
  },
  {
    rule: "PSU_PCIE_CONNECTORS",
    name: "card needs two 8-pin, supply has two",
    build: aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 2 }] }) }),
    fires: false,
  },

  // PSU_12VHPWR_NATIVE
  {
    rule: "PSU_12VHPWR_NATIVE",
    name: "supply has a native 12V-2x6",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "PSU_12VHPWR_NATIVE",
    name: "card needs 12V-2x6, supply has none",
    build: aBuild({
      psu: aPsu({ connectors: connectors({ eps8: 2, pcie8: 4, sata: 6, molex: 2 }) }),
    }),
    fires: true,
  },

  // PSU_SATA_CONNECTORS
  {
    rule: "PSU_SATA_CONNECTORS",
    name: "one NVMe drive, no SATA needed",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "PSU_SATA_CONNECTORS",
    name: "seven SATA drives, six connectors",
    build: aBuild({
      storage: Array.from({ length: 7 }, () =>
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
      ),
    }),
    fires: true,
  },

  // PSU_TRANSIENT_RISK
  {
    rule: "PSU_TRANSIENT_RISK",
    name: "ATX 3.1 supply absorbs spikes",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "PSU_TRANSIENT_RISK",
    name: "spiky card on an older supply with thin margin",
    build: aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 650 }),
    }),
    fires: true,
  },
  {
    rule: "PSU_TRANSIENT_RISK",
    name: "spiky card on an older supply with fat margin",
    build: aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 1000 }),
    }),
    fires: false,
  },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("power rule quality", () => {
  it("states the estimated load and the supply's rating", () => {
    const [finding] = evaluateRule(
      aBuild({ psu: aPsu({ wattage: 400 }) }),
      byId("PSU_WATTAGE_MIN"),
    );
    expect(finding?.detail).toContain("487");
    expect(finding?.detail).toContain("400");
  });

  it("names the missing connector type and counts", () => {
    const build = aBuild({ gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 3 }] }) });
    const [finding] = evaluateRule(build, byId("PSU_PCIE_CONNECTORS"));
    expect(finding?.detail).toContain("3");
    expect(finding?.detail).toContain("2");
  });

  it("recommends a real wattage, not an arbitrary number", () => {
    const [finding] = evaluateRule(
      aBuild({ psu: aPsu({ wattage: 400 }) }),
      byId("PSU_WATTAGE_MIN"),
    );
    expect(finding?.fixes[0]?.constraints?.wattage?.gte).toBe(750);
  });

  // A13: excess rated capacity is money spent, not a hazard.
  it("marks PSU_OVERSIZED as an optimization, not a warning", () => {
    expect(byId("PSU_OVERSIZED").severity).toBe("OPTIMIZATION");
  });

  it("names the shutdown symptom in the transient warning", () => {
    const build = aBuild({
      gpu: aGpu({ transientMultiplier: 2.0 }),
      psu: aPsu({ atxVersion: "2.52", wattage: 650 }),
    });
    const [finding] = evaluateRule(build, byId("PSU_TRANSIENT_RISK"));
    expect(finding?.detail).toContain("shutting off");
  });

  it("covers every rule the task promises", () => {
    expect(POWER_RULES.map((r) => r.id).sort()).toEqual([
      "PSU_12VHPWR_NATIVE",
      "PSU_EPS_CONNECTORS",
      "PSU_HEADROOM_LOW",
      "PSU_OVERSIZED",
      "PSU_PCIE_CONNECTORS",
      "PSU_SATA_CONNECTORS",
      "PSU_TRANSIENT_RISK",
      "PSU_WATTAGE_MIN",
    ]);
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
 * AGENTS.md section 4 invariant 4, and this is the task where it bites hardest.
 *
 * Four of these rules call `estimateLoad`, which reads ten fields across six
 * categories. The plan declared three of them. An undeclared read bypasses
 * confidence gating entirely: the rule keeps emitting BLOCKER on data the gate
 * never checked, and nothing looks wrong — which is exactly why a transitive
 * read set hidden behind a helper call is the easiest way to introduce one.
 */
describe("declared reads", () => {
  const loadReads = LOAD_ESTIMATE_READS.map((r) => `${r.category}.${r.field}`);

  const EXPECTED: Record<string, string[]> = {
    PSU_WATTAGE_MIN: ["psu.wattage", ...loadReads],
    PSU_HEADROOM_LOW: ["psu.wattage", ...loadReads],
    PSU_OVERSIZED: ["psu.wattage", ...loadReads],
    PSU_EPS_CONNECTORS: ["motherboard.epsConnectorsRequired", "psu.connectors"],
    PSU_PCIE_CONNECTORS: ["gpu.powerConnectors", "psu.connectors"],
    PSU_12VHPWR_NATIVE: ["gpu.powerConnectors", "psu.connectors"],
    PSU_SATA_CONNECTORS: ["psu.connectors", "storage.interface"],
    PSU_TRANSIENT_RISK: [
      "gpu.tbpW",
      "gpu.transientMultiplier",
      "psu.atxVersion",
      "psu.wattage",
      ...loadReads,
    ],
  };

  for (const [id, expected] of Object.entries(EXPECTED)) {
    it(`${id} declares exactly the fields it reads`, () => {
      const actual = byId(id)
        .reads.map((r) => `${r.category}.${r.field}`)
        .sort();
      expect(actual).toEqual([...new Set(expected)].sort());
    });
  }

  it("has an expectation for every registered rule", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(POWER_RULES.map((r) => r.id).sort());
  });

  // If estimateLoad grows a field, every rule calling it must gain that read.
  // Pinning the helper's own set is what makes that a compile-and-test failure
  // rather than a silent gating hole.
  it("pins the field set estimateLoad actually touches", () => {
    expect(loadReads.slice().sort()).toEqual([
      "case.includedFans",
      "cooler.fanCount",
      "cooler.type",
      "cpu.pptW",
      "gpu.recommendedPsuW",
      "gpu.tbpW",
      "memory.moduleCount",
      "motherboard.chipset",
      "storage.formFactor",
      "storage.interface",
    ]);
  });
});

/** One fault, one finding. PSU_WATTAGE_MIN owns the undersized case. */
describe("suppression", () => {
  it("PSU_HEADROOM_LOW stays silent when the supply is undersized", () => {
    expect(byId("PSU_HEADROOM_LOW").supersededBy).toContain("PSU_WATTAGE_MIN");
    expect(evaluateRule(aBuild({ psu: aPsu({ wattage: 400 }) }), byId("PSU_HEADROOM_LOW"))).toEqual(
      [],
    );
  });
});
