import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import {
  aBuild,
  aCase,
  aCooler,
  aCpu,
  aGpu,
  aMemory,
  aMotherboard,
  aStorage,
} from "../testing/fixtures";
import { declaredReads, observedReads } from "../testing/reads";
import type { Build, Rule } from "../types";
import { ADVISORY_RULES } from "./advisory";

function byId(id: string): Rule {
  const rule = ADVISORY_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  {
    rule: "MEM_ASYMMETRIC_POPULATION",
    name: "two sticks, dual channel",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "MEM_ASYMMETRIC_POPULATION",
    name: "three sticks on a dual-channel CPU",
    build: aBuild({ memory: [aMemory({ moduleCount: 3 })] }),
    fires: true,
  },
  {
    rule: "MEM_ASYMMETRIC_POPULATION",
    name: "one stick is not asymmetric, just single-channel",
    build: aBuild({ memory: [aMemory({ moduleCount: 1 })] }),
    fires: false,
  },

  {
    rule: "MEM_SINGLE_CHANNEL",
    name: "one stick",
    build: aBuild({ memory: [aMemory({ moduleCount: 1 })] }),
    fires: true,
  },
  { rule: "MEM_SINGLE_CHANNEL", name: "two sticks", build: aBuild(), fires: false },

  { rule: "M2_GEN_DOWNGRADE", name: "gen 4 drive in a gen 5 slot", build: aBuild(), fires: false },
  {
    rule: "M2_GEN_DOWNGRADE",
    name: "gen 5 drive, no slot newer than gen 4",
    build: aBuild({
      storage: [aStorage({ interface: "PCIe 5.0 x4" })],
      motherboard: aMotherboard({
        m2Slots: [
          {
            slotKey: "M",
            lengths: ["2280"],
            protocols: ["nvme"],
            pcieGen: 4,
            laneSource: "cpu",
            sharedWith: [],
          },
        ],
      }),
    }),
    fires: true,
  },

  { rule: "GPU_GEN_DOWNGRADE", name: "gen 5 card in a gen 5 slot", build: aBuild(), fires: false },
  {
    rule: "GPU_GEN_DOWNGRADE",
    name: "gen 5 card in a gen 4 slot",
    build: aBuild({
      motherboard: aMotherboard({
        pcieSlots: [{ physical: "x16", electrical: 16, gen: 4, bifurcation: false }],
      }),
    }),
    fires: true,
  },

  { rule: "CHIPSET_NO_CPU_OC", name: "unlocked CPU on B850", build: aBuild(), fires: false },
  {
    rule: "CHIPSET_NO_CPU_OC",
    name: "unlocked CPU on A620",
    build: aBuild({ motherboard: aMotherboard({ chipset: "A620" }) }),
    fires: true,
  },
  {
    rule: "CHIPSET_NO_CPU_OC",
    name: "locked CPU on A620",
    build: aBuild({
      cpu: aCpu({ unlocked: false }),
      motherboard: aMotherboard({ chipset: "A620" }),
    }),
    fires: false,
  },

  { rule: "NO_WIFI", name: "board has Wi-Fi", build: aBuild(), fires: false },
  {
    rule: "NO_WIFI",
    name: "board has none",
    build: aBuild({ motherboard: aMotherboard({ wifiStandard: null }) }),
    fires: true,
  },

  { rule: "INCLUDED_COOLER", name: "CPU ships without a cooler", build: aBuild(), fires: false },
  {
    rule: "INCLUDED_COOLER",
    name: "CPU ships with one and a separate cooler is chosen",
    build: aBuild({ cpu: aCpu({ includedCooler: true }) }),
    fires: true,
  },

  { rule: "NO_INCLUDED_FANS", name: "case ships with three", build: aBuild(), fires: false },
  {
    rule: "NO_INCLUDED_FANS",
    name: "case ships with none",
    build: aBuild({ case: aCase({ includedFans: 0 }) }),
    fires: true,
  },

  { rule: "CASE_AIRFLOW_RESTRICTED", name: "mesh front, hot build", build: aBuild(), fires: false },
  {
    rule: "CASE_AIRFLOW_RESTRICTED",
    name: "glass front, hot build",
    build: aBuild({
      case: aCase({ frontPanelMaterial: "Tempered glass" }),
      gpu: aGpu({ tbpW: 400 }),
    }),
    fires: true,
  },
  {
    rule: "CASE_AIRFLOW_RESTRICTED",
    name: "glass front, cool build",
    build: aBuild({
      case: aCase({ frontPanelMaterial: "Tempered glass" }),
      gpu: aGpu({ tbpW: 100 }),
    }),
    fires: false,
  },

  { rule: "CUSTOM_LOOP_UNVERIFIABLE", name: "air cooler", build: aBuild(), fires: false },
  {
    rule: "CUSTOM_LOOP_UNVERIFIABLE",
    name: "custom loop",
    build: aBuild({ cooler: aCooler({ type: "custom" }) }),
    fires: true,
  },

  { rule: "STORAGE_UNDERSIZED", name: "2TB", build: aBuild(), fires: false },
  {
    rule: "STORAGE_UNDERSIZED",
    name: "256GB total",
    build: aBuild({ storage: [aStorage({ capacityGb: 256 })] }),
    fires: true,
  },

  { rule: "UPGRADE_PATH_LIMITED", name: "current platform", build: aBuild(), fires: false },
  {
    rule: "UPGRADE_PATH_LIMITED",
    name: "end-of-life socket",
    build: aBuild({
      cpu: aCpu({ socket: "AM4" }),
      motherboard: aMotherboard({ socket: "AM4" }),
    }),
    fires: true,
  },
];

describe.each(CASES)("$rule: $name", ({ rule, build, fires }) => {
  it(fires ? "fires" : "passes", () => {
    expect(evaluateRule(build, byId(rule))).toHaveLength(fires ? 1 : 0);
  });
});

describe("advisory rule quality", () => {
  it("never emits BLOCKER or WARNING", () => {
    expect(
      ADVISORY_RULES.every((r) => r.severity === "INFO" || r.severity === "OPTIMIZATION"),
    ).toBe(true);
  });

  // PRD section 9.3, enforced mechanically: technical vocabulary belongs in
  // `detail`, never in the headline a first-time builder reads first.
  it("explains consequences in plain language, with no jargon in the title", () => {
    const jargon = /PCIe|VRM|DIMM|chipset|bifurcation|TDP/i;
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      for (const finding of evaluateRule(build, byId(rule))) {
        expect(finding.title, `${rule} title uses jargon`).not.toMatch(jargon);
      }
    }
  });

  it("covers every rule the task promises", () => {
    expect(ADVISORY_RULES.map((r) => r.id).sort()).toEqual([
      "CASE_AIRFLOW_RESTRICTED",
      "CHIPSET_NO_CPU_OC",
      "CUSTOM_LOOP_UNVERIFIABLE",
      "GPU_GEN_DOWNGRADE",
      "INCLUDED_COOLER",
      "M2_GEN_DOWNGRADE",
      "MEM_ASYMMETRIC_POPULATION",
      "MEM_SINGLE_CHANNEL",
      "NO_INCLUDED_FANS",
      "NO_WIFI",
      "STORAGE_UNDERSIZED",
      "UPGRADE_PATH_LIMITED",
    ]);
  });

  // A5. Deleted as a false BLOCKER; this is what replaced it, at INFO.
  it("carries the MEM_CHANNEL_CONFIG replacement at INFO severity", () => {
    expect(byId("MEM_ASYMMETRIC_POPULATION").severity).toBe("INFO");
  });
});

/** AGENTS.md section 4 invariant 4. See `testing/reads.ts`. */
describe("declared reads", () => {
  for (const rule of ADVISORY_RULES) {
    const builds = CASES.filter((c) => c.rule === rule.id).map((c) => c.build);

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

  it("exercises every registered rule", () => {
    const covered = new Set(CASES.map((c) => c.rule));
    expect([...covered].sort()).toEqual(ADVISORY_RULES.map((r) => r.id).sort());
  });
});
