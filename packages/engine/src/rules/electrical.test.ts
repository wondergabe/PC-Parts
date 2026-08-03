import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import { aBuild, aCase, aCooler, aCpu, aGpu, aMemory, aMotherboard } from "../testing/fixtures";
import { declaredReads, observedReads } from "../testing/reads";
import type { Build, Rule } from "../types";
import { ELECTRICAL_RULES } from "./electrical";

function byId(id: string): Rule {
  const rule = ELECTRICAL_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const only12vHeaders = aMotherboard({
  internalHeaders: { usb2: 2, usb3: 2, usbCFront: 1, fan: 6, argb: 0, rgb: 2 },
});

// Fixture board: supports the fixture CPU from BIOS 1.20, ships with 2.10, has
// Flashback. Fixture CPU: pptW 88, maxMemorySpeedMts 5600, UDIMM/CUDIMM.
// Fixture memory is 5600 MT/s — the CPU's official speed — so the baseline
// build stays free of findings. Faster kits are opted into per case below.
const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // CPU_BOARD_FIRMWARE_SUPPORT
  {
    rule: "CPU_BOARD_FIRMWARE_SUPPORT",
    name: "supported, shipped BIOS new enough",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "CPU_BOARD_FIRMWARE_SUPPORT",
    name: "CPU absent from the support list",
    build: aBuild({ motherboard: aMotherboard({ cpuSupport: [] }) }),
    fires: true,
  },
  {
    rule: "CPU_BOARD_FIRMWARE_SUPPORT",
    name: "shipped BIOS too old, but board has Flashback",
    build: aBuild({ motherboard: aMotherboard({ shippedBiosVersion: "1.00" }) }),
    fires: true,
  },
  {
    rule: "CPU_BOARD_FIRMWARE_SUPPORT",
    name: "shipped BIOS unknown",
    build: aBuild({ motherboard: aMotherboard({ shippedBiosVersion: null }) }),
    fires: true,
  },
  {
    rule: "CPU_BOARD_FIRMWARE_SUPPORT",
    name: "BIOS too old and no Flashback — will not start out of the box",
    build: aBuild({
      motherboard: aMotherboard({ shippedBiosVersion: "1.00", biosFlashback: false }),
    }),
    fires: true,
  },

  // MEMORY_MODULE_CLASS
  { rule: "MEMORY_MODULE_CLASS", name: "UDIMM in a consumer board", build: aBuild(), fires: false },
  {
    rule: "MEMORY_MODULE_CLASS",
    name: "RDIMM in a consumer board",
    build: aBuild({ memory: [aMemory({ moduleClass: "RDIMM" })] }),
    fires: true,
  },
  {
    rule: "MEMORY_MODULE_CLASS",
    name: "second kit is the wrong class",
    build: aBuild({ memory: [aMemory(), aMemory({ moduleClass: "RDIMM" })] }),
    fires: true,
  },

  // FRONT_IO_ELECTRICAL_MATCH
  {
    rule: "FRONT_IO_ELECTRICAL_MATCH",
    name: "5V case lighting, 5V header available",
    build: aBuild(),
    fires: false,
  },
  {
    rule: "FRONT_IO_ELECTRICAL_MATCH",
    name: "5V case lighting, board has only 12V headers",
    build: aBuild({ motherboard: only12vHeaders }),
    fires: true,
  },
  {
    rule: "FRONT_IO_ELECTRICAL_MATCH",
    name: "case has no lighting at all",
    build: aBuild({ case: aCase({ lightingConnector: null }), motherboard: only12vHeaders }),
    fires: false,
  },

  // GPU_POWER_CABLE_CLEARANCE — boundary at 35mm
  { rule: "GPU_POWER_CABLE_CLEARANCE", name: "roomy case", build: aBuild(), fires: false },
  {
    rule: "GPU_POWER_CABLE_CLEARANCE",
    name: "exactly the minimum bend clearance",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: 35 }) }),
    fires: false,
  },
  {
    rule: "GPU_POWER_CABLE_CLEARANCE",
    name: "1mm under the minimum",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: 34 }) }),
    fires: true,
  },
  {
    rule: "GPU_POWER_CABLE_CLEARANCE",
    name: "unknown clearance — cannot determine, stays silent",
    build: aBuild({ case: aCase({ sidePanelClearanceMm: null }) }),
    fires: false,
  },
  {
    rule: "GPU_POWER_CABLE_CLEARANCE",
    name: "card uses 8-pin, not 12V-2x6",
    build: aBuild({
      case: aCase({ sidePanelClearanceMm: 20 }),
      gpu: aGpu({ powerConnectors: [{ type: "pcie8", count: 2 }] }),
    }),
    fires: false,
  },

  // COOLER_TDP_INSUFFICIENT
  { rule: "COOLER_TDP_INSUFFICIENT", name: "250W cooler, 88W CPU", build: aBuild(), fires: false },
  {
    rule: "COOLER_TDP_INSUFFICIENT",
    name: "exactly matches the CPU's sustained draw",
    build: aBuild({ cooler: aCooler({ tdpRatingW: 88 }), cpu: aCpu({ pptW: 88 }) }),
    fires: false,
  },
  {
    rule: "COOLER_TDP_INSUFFICIENT",
    name: "65W cooler, 200W CPU",
    build: aBuild({ cooler: aCooler({ tdpRatingW: 65 }), cpu: aCpu({ pptW: 200 }) }),
    fires: true,
  },

  // MEM_SPEED_UNSUPPORTED
  { rule: "MEM_SPEED_UNSUPPORTED", name: "at the official speed", build: aBuild(), fires: false },
  {
    rule: "MEM_SPEED_UNSUPPORTED",
    name: "6000 on a 5600 CPU — needs EXPO enabling",
    build: aBuild({ memory: [aMemory({ speedMts: 6000 })] }),
    fires: true,
  },

  // MEM_4DIMM_HIGH_SPEED
  {
    rule: "MEM_4DIMM_HIGH_SPEED",
    name: "two sticks at 6000",
    build: aBuild({ memory: [aMemory({ speedMts: 6000 })] }),
    fires: false,
  },
  {
    rule: "MEM_4DIMM_HIGH_SPEED",
    name: "four sticks at 6000",
    build: aBuild({ memory: [aMemory({ moduleCount: 4, speedMts: 6000 })] }),
    fires: true,
  },
  {
    rule: "MEM_4DIMM_HIGH_SPEED",
    name: "four sticks at a conservative speed",
    build: aBuild({ memory: [aMemory({ moduleCount: 4, speedMts: 5200 })] }),
    fires: false,
  },
  {
    rule: "MEM_4DIMM_HIGH_SPEED",
    name: "four sticks of DDR4 — the limit is a DDR5 behaviour",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, speedMts: 6000, type: "DDR4" })],
    }),
    fires: false,
  },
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

  // Version segments compare numerically. String comparison puts "2.10" before
  // "2.9", which would silently pass a board whose BIOS is too old — a no-POST
  // failure reported as compatible.
  it("treats 2.10 as newer than 2.9, not older", () => {
    const build = aBuild({
      motherboard: aMotherboard({
        shippedBiosVersion: "2.10",
        cpuSupport: [{ cpuMpn: "CPU-MPN", minBiosVersion: "2.9" }],
      }),
    });
    expect(evaluateRule(build, byId("CPU_BOARD_FIRMWARE_SUPPORT"))).toEqual([]);
  });

  it("names the damage risk for a 5V-on-12V mismatch", () => {
    const build = aBuild({ motherboard: only12vHeaders });
    const [finding] = evaluateRule(build, byId("FRONT_IO_ELECTRICAL_MATCH"));
    expect(finding?.severity).toBe("BLOCKER");
    expect(finding?.detail).toContain("12V");
  });

  it("covers every rule the task promises", () => {
    expect(ELECTRICAL_RULES.map((r) => r.id).sort()).toEqual([
      "COOLER_TDP_INSUFFICIENT",
      "CPU_BOARD_FIRMWARE_SUPPORT",
      "FRONT_IO_ELECTRICAL_MATCH",
      "GPU_POWER_CABLE_CLEARANCE",
      "MEMORY_MODULE_CLASS",
      "MEM_4DIMM_HIGH_SPEED",
      "MEM_SPEED_UNSUPPORTED",
    ]);
  });

  it("names parts in every finding", () => {
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule));
      expect(finding?.parts.length, `${rule} names no parts`).toBeGreaterThan(0);
    }
  });
});

/**
 * AGENTS.md section 4 invariant 4, enforced by observing the predicate rather
 * than by restating its declaration. See `testing/reads.ts`.
 */
describe("declared reads", () => {
  for (const rule of ELECTRICAL_RULES) {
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
    expect([...covered].sort()).toEqual(ELECTRICAL_RULES.map((r) => r.id).sort());
  });
});
