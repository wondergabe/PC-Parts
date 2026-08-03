import { describe, expect, it } from "vitest";
import { evaluateRule } from "../runner";
import { aBuild, aCooler, aCpu, aMemory, aMotherboard, unverify } from "../testing/fixtures";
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
 * AGENTS.md section 4 invariant 4: `reads` must list every field the predicate
 * actually touches. An undeclared read bypasses confidence gating entirely —
 * the rule keeps emitting BLOCKER on data the gate never checked, and nothing
 * looks wrong. It is the highest-severity bug class in this engine because it
 * fails silently.
 *
 * The plan asserted this for MEM_CAPACITY_MAX only. Every rule is pinned here,
 * because a per-rule invariant checked on one rule is not checked.
 */
describe("declared reads", () => {
  const EXPECTED: Record<string, string[]> = {
    SOCKET_CPU_MB: ["cpu.socket", "motherboard.socket"],
    COOLER_SOCKET_SUPPORT: ["cooler.socketSupport", "cpu.socket"],
    MEM_TYPE_MATCH: ["cpu.memoryTypes", "memory.type", "motherboard.memoryType"],
    MEM_SLOT_COUNT: ["memory.moduleCount", "motherboard.memorySlots"],
    MEM_CAPACITY_MAX: [
      "cpu.maxMemoryGb",
      "memory.moduleCapacityGb",
      "memory.moduleCount",
      "motherboard.maxMemoryGb",
    ],
    GRAPHICS_PRESENT: ["cpu.integratedGraphics", "motherboard.displayOutputs"],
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
    expect(Object.keys(EXPECTED).sort()).toEqual(PLATFORM_RULES.map((r) => r.id).sort());
  });

  // The declarations above are only worth anything if the runner acts on them.
  // This closes the loop on a real rule rather than a synthetic one: unverify a
  // field SOCKET_CPU_MB declares, and its BLOCKER must come back as a WARNING.
  it("gates a real BLOCKER on the confidence of a field it declares", () => {
    const build = aBuild({ motherboard: aMotherboard({ socket: "LGA1851" }) });
    const mb = build.motherboard;
    if (!mb) throw new Error("fixture has no motherboard");
    build.motherboard = unverify(mb, "socket");

    const [finding] = evaluateRule(build, byId("SOCKET_CPU_MB"));
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.downgradedFrom).toBe("BLOCKER");
  });
});
