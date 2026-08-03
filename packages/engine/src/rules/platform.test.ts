import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import { aBuild, aCooler, aCpu, aMemory, aMotherboard, unverify } from "../testing/fixtures";
import { declaredReads, observedReads } from "../testing/reads";
import type { Build, Rule } from "../types";
import { PLATFORM_RULES } from "./platform";

function byId(id: string): Rule {
  const rule = PLATFORM_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

const CASES: { rule: string; name: string; build: Build; fires: boolean }[] = [
  // SOCKET_CPU_MB
  { rule: "SOCKET_CPU_MB", name: "matching sockets", build: aBuild(), fires: false },
  {
    rule: "SOCKET_CPU_MB",
    name: "mismatched sockets",
    build: aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) }),
    fires: true,
  },

  // COOLER_SOCKET_SUPPORT
  { rule: "COOLER_SOCKET_SUPPORT", name: "cooler supports socket", build: aBuild(), fires: false },
  {
    rule: "COOLER_SOCKET_SUPPORT",
    name: "cooler lacks socket",
    build: aBuild({ cooler: aCooler({ socketSupport: ["LGA1700"] }) }),
    fires: true,
  },

  // MEM_TYPE_MATCH
  { rule: "MEM_TYPE_MATCH", name: "DDR5 throughout", build: aBuild(), fires: false },
  {
    rule: "MEM_TYPE_MATCH",
    name: "DDR4 kit on a DDR5 board",
    build: aBuild({ memory: [aMemory({ type: "DDR4" })] }),
    fires: true,
  },
  {
    rule: "MEM_TYPE_MATCH",
    name: "board and CPU disagree",
    build: aBuild({ cpu: aCpu({ memoryTypes: ["DDR4"] }) }),
    fires: true,
  },
  {
    rule: "MEM_TYPE_MATCH",
    name: "second kit is the mismatched one",
    build: aBuild({ memory: [aMemory(), aMemory({ type: "DDR4" })] }),
    fires: true,
  },

  // MEM_SLOT_COUNT — boundary
  {
    rule: "MEM_SLOT_COUNT",
    name: "exactly fills the slots",
    build: aBuild({ memory: [aMemory({ moduleCount: 4 })] }),
    fires: false,
  },
  {
    rule: "MEM_SLOT_COUNT",
    name: "one module too many",
    build: aBuild({ memory: [aMemory({ moduleCount: 4 }), aMemory({ moduleCount: 1 })] }),
    fires: true,
  },

  // MEM_CAPACITY_MAX — boundary
  {
    rule: "MEM_CAPACITY_MAX",
    name: "exactly at the maximum",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 48 })],
      motherboard: aMotherboard({ maxMemoryGb: 192 }),
    }),
    fires: false,
  },
  {
    rule: "MEM_CAPACITY_MAX",
    name: "one module over the CPU maximum",
    build: aBuild({
      memory: [aMemory({ moduleCount: 4, moduleCapacityGb: 64 })],
      cpu: aCpu({ maxMemoryGb: 192 }),
    }),
    fires: true,
  },

  // GRAPHICS_PRESENT
  { rule: "GRAPHICS_PRESENT", name: "discrete GPU present", build: aBuild(), fires: false },
  {
    rule: "GRAPHICS_PRESENT",
    name: "no GPU but CPU has integrated graphics",
    build: aBuild({ gpu: undefined }),
    fires: false,
  },
  {
    rule: "GRAPHICS_PRESENT",
    name: "no GPU and no integrated graphics",
    build: aBuild({ gpu: undefined, cpu: aCpu({ integratedGraphics: null }) }),
    fires: true,
  },
  {
    rule: "GRAPHICS_PRESENT",
    name: "iGPU present but board has no video outputs",
    build: aBuild({ gpu: undefined, motherboard: aMotherboard({ displayOutputs: [] }) }),
    fires: true,
  },
  {
    rule: "GRAPHICS_PRESENT",
    name: "silent on a partial build — CPU and board only",
    build: {
      cpu: aCpu({ integratedGraphics: null }),
      motherboard: aMotherboard(),
      memory: [],
      storage: [],
    },
    fires: false,
  },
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

  it("covers every rule the task promises", () => {
    expect(PLATFORM_RULES.map((r) => r.id).sort()).toEqual([
      "COOLER_SOCKET_SUPPORT",
      "GRAPHICS_PRESENT",
      "MEM_CAPACITY_MAX",
      "MEM_SLOT_COUNT",
      "MEM_TYPE_MATCH",
      "SOCKET_CPU_MB",
    ]);
  });

  // A5: three DIMMs on a dual-channel CPU work — they run in flex mode.
  // Blocking that was a false blocker, the worst failure this engine has.
  it("does not implement MEM_CHANNEL_CONFIG", () => {
    expect(PLATFORM_RULES.map((r) => r.id)).not.toContain("MEM_CHANNEL_CONFIG");
  });

  it("puts exact values in the detail", () => {
    const build = aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) });
    const [finding] = evaluateRule(build, byId("SOCKET_CPU_MB"));
    expect(finding?.detail).toContain("AM5");
    expect(finding?.detail).toContain("LGA1851");
  });

  it("offers at least one fix per finding", () => {
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule));
      expect(finding?.fixes.length, `${rule} has no fix`).toBeGreaterThan(0);
    }
  });

  it("names the offending parts in every finding", () => {
    for (const { rule, build } of CASES.filter((c) => c.fires)) {
      const [finding] = evaluateRule(build, byId(rule));
      expect(finding?.parts.length, `${rule} names no parts`).toBeGreaterThan(0);
    }
  });
});

/**
 * AGENTS.md section 4 invariant 4, enforced by observing the predicate rather
 * than by restating its declaration. See `testing/reads.ts` for why a
 * hand-written expectation map is not a mechanism.
 */
describe("declared reads", () => {
  for (const rule of PLATFORM_RULES) {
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
    expect([...covered].sort()).toEqual(PLATFORM_RULES.map((r) => r.id).sort());
  });
});
