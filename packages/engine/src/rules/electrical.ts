import type { Rule, RuleResult } from "../types";

/**
 * Compares dotted version strings numerically: "2.10" > "1.00", "2.10" > "2.9".
 *
 * Numerically per segment on purpose. String comparison puts "2.10" before
 * "2.9", which would silently pass a board whose BIOS is too old — a no-POST
 * failure reported as compatible.
 */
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

/**
 * Replaces Appendix B's BIOS_UPDATE_REQUIRED, which was under-severe. A CPU
 * absent from the board's support list, on a board with no BIOS Flashback, is
 * not a warning — it is a machine that will not start.
 */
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
    const { cpu, motherboard: mb } = build;
    if (!cpu || !mb) return null;
    const entry = mb.specs.cpuSupport.find((e) => e.cpuMpn === cpu.mpn);

    if (entry === undefined) {
      return {
        title: "This motherboard doesn't support this processor",
        detail: `The ${cpu.name} is not on the ${mb.name}'s supported processor list. Even with a matching socket, the board will not start with it.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board that supports this processor",
          },
          {
            kind: "swap",
            category: "cpu",
            description: "Choose a processor this board supports",
          },
        ],
      };
    }

    const shipped = mb.specs.shippedBiosVersion;
    if (shipped !== null && versionAtLeast(shipped, entry.minBiosVersion)) return null;

    const unknown = shipped === null;
    if (mb.specs.biosFlashback) {
      const which = unknown
        ? "We don't know which version this board ships with."
        : `This board ships with ${shipped}.`;
      return {
        title: unknown
          ? "This board may need a BIOS update before it starts"
          : "This board needs a BIOS update before it starts",
        detail: `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer. ${which} It has BIOS Flashback, so you can update it from a USB stick without installing a processor first. Do this before assembling.`,
        parts: [cpu.partId, mb.partId],
        fixes: [],
      };
    }

    const which = unknown
      ? "and we cannot confirm what this board ships with."
      : `but this board ships with ${shipped}.`;
    return {
      title: "This combination will not start out of the box",
      detail: `The ${cpu.name} needs BIOS ${entry.minBiosVersion} or newer, ${which} The ${mb.name} has no BIOS Flashback, so updating requires an older processor you probably don't have.`,
      parts: [cpu.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with BIOS Flashback",
          constraints: { biosFlashback: { oneOf: ["true"] } },
        },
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
  evaluate: (build): RuleResult | null => {
    const cpu = build.cpu;
    if (!cpu) return null;
    const supported = cpu.specs.supportedModuleClasses;
    const kit = build.memory.find((k) => !supported.includes(k.specs.moduleClass));
    if (kit === undefined) return null;
    return {
      title: "This type of memory won't work with this processor",
      detail: `The ${kit.name} is ${kit.specs.moduleClass} memory. The ${cpu.name} takes ${supported.join(" or ")}. These are electrically different and the system will not start — this is not the same as DDR4 versus DDR5.`,
      parts: [kit.partId, cpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose ${supported.join(" or ")} memory`,
          constraints: { moduleClass: { oneOf: [...supported] } },
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const { case: pcCase, motherboard: mb } = build;
    if (!pcCase || !mb) return null;
    const connector = pcCase.specs.lightingConnector;
    if (connector === null) return null;

    const headers = mb.specs.internalHeaders;
    if (connector !== "argb_5v" || headers.argb !== 0 || headers.rgb === 0) return null;
    return {
      title: "Connecting this case's lighting could destroy it",
      detail: `The ${pcCase.name} uses 5V addressable lighting, but the ${mb.name} only has 12V RGB headers. The connectors physically fit, and plugging one into the other applies 12V to 5V devices and permanently damages them. The lighting simply cannot be connected to this board.`,
      parts: [pcCase.partId, mb.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: "Choose a board with a 5V addressable (ARGB) header",
        },
      ],
    };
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
  evaluate: (build): RuleResult | null => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    if (!gpu.specs.powerConnectors.some((c) => c.type === "12v_2x6")) return null;

    const clearance = pcCase.specs.sidePanelClearanceMm;
    // Unknown clearance cannot be judged. Staying silent is correct — a guess
    // here would be a warning the user cannot act on.
    if (clearance === null || clearance >= CABLE_BEND_CLEARANCE_MM) return null;

    return {
      title: "The graphics card's power cable may not fit beside the side panel",
      detail: `The ${gpu.name} uses a 12V-2x6 connector on its top edge. The cable needs about ${CABLE_BEND_CLEARANCE_MM}mm to bend safely, but the ${pcCase.name} leaves ${clearance}mm. Forcing the bend stresses a connector with a known history of overheating, and the side panel may not close.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "case",
          description: `Choose a case with at least ${CABLE_BEND_CLEARANCE_MM}mm of side clearance`,
          constraints: { sidePanelClearanceMm: { gte: CABLE_BEND_CLEARANCE_MM } },
        },
        {
          kind: "add",
          category: "gpu",
          description: "Use a 90-degree adapter cable rated for this connector",
        },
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
  evaluate: (build): RuleResult | null => {
    const { cooler, cpu } = build;
    if (!cooler || !cpu) return null;
    if (cooler.specs.tdpRatingW >= cpu.specs.pptW) return null;
    return {
      title: "This cooler may not keep up with this processor",
      detail: `The ${cpu.name} can draw ${cpu.specs.pptW}W under sustained load, but the ${cooler.name} is rated for ${cooler.specs.tdpRatingW}W. The system will run, but the processor will slow itself down to stay cool, and the fans will be loud.`,
      parts: [cooler.partId, cpu.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler rated for at least ${cpu.specs.pptW}W`,
          constraints: { tdpRatingW: { gte: cpu.specs.pptW } },
        },
      ],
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
  evaluate: (build): RuleResult | null => {
    const cpu = build.cpu;
    if (!cpu) return null;
    const kit = build.memory.find((k) => k.specs.speedMts > cpu.specs.maxMemorySpeedMts);
    if (kit === undefined) return null;
    return {
      title: "This memory runs slower than advertised until you switch a setting on",
      detail: `The ${kit.name} is rated ${kit.specs.speedMts} MT/s, but the ${cpu.name} officially supports ${cpu.specs.maxMemorySpeedMts} MT/s. It will start at the slower speed until you enable ${kit.specs.profileType} in the BIOS — a single setting, but one nobody tells first-time builders about.`,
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
  evaluate: (build): RuleResult | null => {
    const [first, ...rest] = build.memory;
    if (!first) return null;
    const modules = build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
    if (modules < 4) return null;
    const fastest = rest.reduce(
      (max, k) => (k.specs.speedMts > max.specs.speedMts ? k : max),
      first,
    );
    if (fastest.specs.type !== "DDR5" || fastest.specs.speedMts <= 5600) return null;
    return {
      title: "Four sticks of fast memory often won't run at their rated speed",
      detail: `You have ${modules} sticks rated ${fastest.specs.speedMts} MT/s. With all four slots filled, DDR5 commonly refuses to run above about 5600 MT/s regardless of the rating — an electrical limit, not a fault. Two larger sticks usually perform better than four smaller ones.`,
      parts: build.memory.map((k) => k.partId),
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: "Use a 2-stick kit of the same total capacity",
          constraints: { moduleCount: { lte: 2 } },
        },
      ],
    };
  },
};

export const ELECTRICAL_RULES: Rule[] = [
  CPU_BOARD_FIRMWARE_SUPPORT,
  MEMORY_MODULE_CLASS,
  FRONT_IO_ELECTRICAL_MATCH,
  GPU_POWER_CABLE_CLEARANCE,
  COOLER_TDP_INSUFFICIENT,
  MEM_SPEED_UNSUPPORTED,
  MEM_4DIMM_HIGH_SPEED,
];
