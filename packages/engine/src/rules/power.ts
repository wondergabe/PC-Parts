import { sataDeviceCount } from "../build";
import {
  LOAD_ESTIMATE_READS,
  TRANSIENT_ESTIMATE_READS,
  estimateLoad,
  estimateTransientPeakW,
} from "../power";
import type { Build, FieldRef, Rule, RuleResult } from "../types";

/**
 * Distinct field references, preserving order.
 *
 * A rule that reads a field directly *and* reaches it through
 * `LOAD_ESTIMATE_READS` would otherwise declare it twice. Both declarations are
 * honest, so the fix is to dedupe rather than to drop one and make the rule's
 * own read implicit.
 */
function distinct(refs: readonly FieldRef[]): FieldRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = `${ref.category}.${ref.field}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** How many connectors of one type the graphics card needs. */
function gpuNeeds(build: Build, type: string): number {
  const connectors = build.gpu?.specs.powerConnectors ?? [];
  return connectors.filter((c) => c.type === type).reduce((n, c) => n + c.count, 0);
}

/**
 * How many connectors of one type the supply provides.
 *
 * `psu.connectors` is a relation — an array of `{ type, count }` — not an
 * object keyed by type. The plan cast it to `Record<string, number>` and
 * indexed it, which compiles only because the cast erases the real shape and
 * returns `undefined` for every lookup at runtime.
 */
function psuHas(build: Build, type: string): number {
  const connectors = build.psu?.specs.connectors ?? [];
  return connectors.filter((c) => c.type === type).reduce((n, c) => n + c.count, 0);
}

const PSU_WATTAGE_MIN: Rule = {
  id: "PSU_WATTAGE_MIN",
  severity: "BLOCKER",
  requires: ["psu"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build): RuleResult | null => {
    const psu = build.psu;
    if (!psu) return null;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW) return null;
    return {
      title: "This power supply isn't powerful enough",
      detail:
        `Your build draws about ${loadW}W under load, but the ${psu.name} provides ` +
        `${psu.specs.wattage}W. We recommend at least ${recommendedPsuW}W to leave headroom.`,
      parts: [psu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply of ${recommendedPsuW}W or more`,
          constraints: { wattage: { gte: recommendedPsuW } },
        },
      ],
    };
  },
};

const PSU_HEADROOM_LOW: Rule = {
  id: "PSU_HEADROOM_LOW",
  severity: "WARNING",
  requires: ["psu"],
  supersededBy: ["PSU_WATTAGE_MIN"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build): RuleResult | null => {
    const psu = build.psu;
    if (!psu) return null;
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
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply of ${recommendedPsuW}W or more`,
          constraints: { wattage: { gte: recommendedPsuW } },
        },
      ],
    };
  },
};

const PSU_OVERSIZED: Rule = {
  id: "PSU_OVERSIZED",
  // A13: excess rated capacity is money spent, not a hazard.
  severity: "OPTIMIZATION",
  requires: ["psu"],
  reads: [{ category: "psu", field: "wattage" }, ...LOAD_ESTIMATE_READS],
  evaluate: (build): RuleResult | null => {
    const psu = build.psu;
    if (!psu) return null;
    const { loadW, recommendedPsuW } = estimateLoad(build);
    if (psu.specs.wattage <= loadW * 2.5) return null;
    return {
      title: "This power supply is much larger than you need",
      detail:
        `Your build draws about ${loadW}W, but the ${psu.name} provides ${psu.specs.wattage}W — ` +
        `more than double. A ${recommendedPsuW}W supply would do the same job for less money.`,
      parts: [psu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Consider a ${recommendedPsuW}W supply instead`,
          constraints: { wattage: { gte: recommendedPsuW, lte: Math.round(loadW * 2) } },
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const { psu, motherboard: mb } = build;
    if (!psu || !mb) return null;
    const required = mb.specs.epsConnectorsRequired;
    const available = psuHas(build, "eps8");
    if (available >= required) return null;
    return {
      title: "This power supply can't power the motherboard",
      detail:
        `The ${mb.name} needs ${required} CPU power cable${required === 1 ? "" : "s"}, but the ` +
        `${psu.name} has ${available}. Without enough, the system won't start.`,
      parts: [psu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} CPU power cables`,
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const required = gpuNeeds(build, "pcie8");
    const available = psuHas(build, "pcie8");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have enough graphics card cables",
      detail:
        `The ${gpu.name} needs ${required} 8-pin PCIe cables, but the ${psu.name} has ` +
        `${available}. Wattage isn't the issue — it's the number of cables.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} 8-pin PCIe cables`,
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const required = gpuNeeds(build, "12v_2x6");
    const available = psuHas(build, "12v_2x6");
    if (required === 0 || available >= required) return null;
    return {
      title: "This power supply doesn't have the right graphics card connector",
      detail: `The ${gpu.name} uses a 12V-2x6 connector, which the ${psu.name} doesn't provide. Adapters exist but add a failure point at a connector known for heat problems — a supply with a native cable is safer.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: "Choose an ATX 3.x supply with a native 12V-2x6 cable",
          constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } },
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const psu = build.psu;
    if (!psu) return null;
    const required = sataDeviceCount(build);
    const available = psuHas(build, "sata");
    if (required <= available) return null;
    return {
      title: "This power supply doesn't have enough drive power cables",
      detail: `Your build has ${required} SATA drives, but the ${psu.name} has ${available} SATA power connectors.`,
      parts: [psu.partId, ...build.storage.map((d) => d.partId)],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply with at least ${required} SATA power connectors`,
        },
      ],
    };
  },
};

const PSU_TRANSIENT_RISK: Rule = {
  id: "PSU_TRANSIENT_RISK",
  severity: "WARNING",
  requires: ["psu", "gpu"],
  reads: distinct([
    { category: "psu", field: "wattage" },
    { category: "psu", field: "atxVersion" },
    ...TRANSIENT_ESTIMATE_READS,
    ...LOAD_ESTIMATE_READS,
  ]),
  evaluate: (build): RuleResult | null => {
    const { psu, gpu } = build;
    if (!psu || !gpu) return null;
    const spiky = gpu.specs.transientMultiplier >= 1.8;
    const modern = psu.specs.atxVersion.startsWith("3");
    if (!spiky || modern) return null;
    const { loadW } = estimateLoad(build);
    if (psu.specs.wattage >= loadW * 1.6) return null;
    // Through the shared estimator, so the wattage meter and this warning
    // cannot state different figures for the same spike.
    const spike = estimateTransientPeakW(build);
    if (spike === null) return null;
    return {
      title: "This graphics card may cause sudden shutdowns with this power supply",
      detail: `The ${gpu.name} briefly spikes to around ${spike}W. The ${psu.name} is an ATX ${psu.specs.atxVersion} design, which isn't built to absorb spikes like that, and at ${psu.specs.wattage}W there isn't enough margin to ride them out. This shows up as the PC shutting off mid-game.`,
      parts: [psu.partId, gpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: "Choose an ATX 3.x supply, which is designed for these spikes",
          constraints: { atxVersion: { oneOf: ["3.0", "3.1"] } },
        },
      ],
    };
  },
};

export const POWER_RULES: Rule[] = [
  PSU_WATTAGE_MIN,
  PSU_HEADROOM_LOW,
  PSU_OVERSIZED,
  PSU_EPS_CONNECTORS,
  PSU_PCIE_CONNECTORS,
  PSU_12VHPWR_NATIVE,
  PSU_SATA_CONNECTORS,
  PSU_TRANSIENT_RISK,
];
