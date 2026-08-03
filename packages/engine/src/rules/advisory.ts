import { LOAD_ESTIMATE_READS, estimateLoad } from "../power";
import type { Build, Rule, RuleResult } from "../types";

/**
 * Sockets no longer receiving new processors, and chipsets that cannot
 * overclock. Both go stale and both must be reviewed each hardware generation.
 *
 * Hardcoding them is acceptable *because these rules are INFO and
 * OPTIMIZATION*. The cost of being wrong is a slightly-off hint, not a rejected
 * build. The same list behind a BLOCKER would not be acceptable.
 */
const EOL_SOCKETS = ["AM4", "LGA1700", "LGA1200"];
const NO_OC_CHIPSETS = ["A620", "A520", "B550", "H610", "H510", "B760", "H770"];

function totalModules(build: Build): number {
  return build.memory.reduce((n, k) => n + k.specs.moduleCount, 0);
}

/** First capture of "PCIe N", or 0 when the string is not a PCIe interface. */
function pcieGenOf(interfaceName: string): number {
  return Number(interfaceName.match(/PCIe (\d)/)?.[1] ?? 0);
}

function advisory(
  id: string,
  requires: Rule["requires"],
  reads: Rule["reads"],
  evaluate: (build: Build) => RuleResult | null,
  severity: Rule["severity"] = "INFO",
): Rule {
  return { id, severity, requires, reads, evaluate };
}

export const ADVISORY_RULES: Rule[] = [
  advisory(
    "MEM_ASYMMETRIC_POPULATION",
    ["memory", "cpu"],
    [
      { category: "memory", field: "moduleCount" },
      { category: "cpu", field: "memoryChannels" },
    ],
    (build) => {
      const cpu = build.cpu;
      if (!cpu) return null;
      const modules = totalModules(build);
      const channels = cpu.specs.memoryChannels;
      if (modules <= 1 || modules % channels === 0) return null;
      return {
        title: "Some of your memory will run slower than the rest",
        detail: `You have ${modules} sticks on a processor that works in groups of ${channels}. This works — it is not a fault — but the memory runs in a mixed mode and is a little slower than an even number of sticks would be.`,
        parts: build.memory.map((k) => k.partId),
        fixes: [
          {
            kind: "swap",
            category: "memory",
            description: `Use ${channels} or ${channels * 2} sticks`,
          },
        ],
      };
    },
  ),

  advisory(
    "MEM_SINGLE_CHANNEL",
    ["memory", "cpu"],
    [
      { category: "memory", field: "moduleCount" },
      { category: "cpu", field: "memoryChannels" },
    ],
    (build) => {
      const cpu = build.cpu;
      if (!cpu) return null;
      if (totalModules(build) !== 1 || cpu.specs.memoryChannels < 2) return null;
      return {
        title: "A second stick of memory would noticeably improve performance",
        detail:
          "With one stick, memory runs at half its potential speed. Two smaller sticks beat one large one — in games this is often worth 10–20% on its own.",
        parts: build.memory.map((k) => k.partId),
        fixes: [{ kind: "swap", category: "memory", description: "Choose a 2-stick kit" }],
      };
    },
  ),

  advisory(
    "M2_GEN_DOWNGRADE",
    ["storage", "motherboard"],
    [
      { category: "storage", field: "interface" },
      { category: "motherboard", field: "m2Slots" },
    ],
    (build) => {
      const mb = build.motherboard;
      if (!mb) return null;
      const drive = build.storage.find((d) => d.specs.interface.startsWith("PCIe"));
      if (drive === undefined) return null;
      const slots = mb.specs.m2Slots;
      if (slots.length === 0) return null;
      // Against the *best* slot on the board, not the first. Slot assignment
      // lives in storage.ts and is not reachable from here; comparing to the
      // maximum is the conservative reading — it never claims a downgrade the
      // user could avoid by using a different slot.
      const bestGen = Math.max(...slots.map((s) => s.pcieGen));
      if (pcieGenOf(drive.specs.interface) <= bestGen) return null;
      return {
        title: "This drive will run slower than its advertised speed",
        detail: `The ${drive.name} is a newer generation than this motherboard's slots support, so it runs at about half its rated speed. In everyday use the difference is almost impossible to notice — this only matters for large file transfers.`,
        parts: [drive.partId, mb.partId],
        fixes: [],
      };
    },
  ),

  advisory(
    "GPU_GEN_DOWNGRADE",
    ["gpu", "motherboard"],
    [
      { category: "gpu", field: "pcieInterface" },
      { category: "motherboard", field: "pcieSlots" },
    ],
    (build) => {
      const { gpu, motherboard: mb } = build;
      if (!gpu || !mb) return null;
      const slot = mb.specs.pcieSlots.find((s) => s.physical === "x16");
      if (slot === undefined) return null;
      if (pcieGenOf(gpu.specs.pcieInterface) <= slot.gen) return null;
      return {
        title: "This graphics card connects at a slower speed than it supports",
        detail: `The ${gpu.name} supports a newer connection than this motherboard offers. Real-world impact is typically 1–3% — not worth changing parts over.`,
        parts: [gpu.partId, mb.partId],
        fixes: [],
      };
    },
  ),

  advisory(
    "CHIPSET_NO_CPU_OC",
    ["cpu", "motherboard"],
    [
      { category: "cpu", field: "unlocked" },
      { category: "motherboard", field: "chipset" },
    ],
    (build) => {
      const { cpu, motherboard: mb } = build;
      if (!cpu || !mb) return null;
      if (!cpu.specs.unlocked) return null;
      if (!NO_OC_CHIPSETS.some((c) => mb.specs.chipset.startsWith(c))) return null;
      return {
        title: "You're paying for overclocking you can't use",
        detail: `The ${cpu.name} can be overclocked, but the ${mb.name} doesn't support it. The build works perfectly — you just can't push the processor beyond its standard speeds. A locked processor would cost less for the same result.`,
        parts: [cpu.partId, mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board that supports overclocking",
          },
        ],
      };
    },
  ),

  advisory(
    "NO_WIFI",
    ["motherboard"],
    [{ category: "motherboard", field: "wifiStandard" }],
    (build) => {
      const mb = build.motherboard;
      if (!mb || mb.specs.wifiStandard !== null) return null;
      return {
        title: "This motherboard has no Wi-Fi",
        detail: `The ${mb.name} needs a wired network connection. A USB adapter or add-in card can add Wi-Fi later.`,
        parts: [mb.partId],
        fixes: [
          {
            kind: "swap",
            category: "motherboard",
            description: "Choose a board with built-in Wi-Fi",
          },
        ],
      };
    },
  ),

  advisory(
    "INCLUDED_COOLER",
    ["cpu", "cooler"],
    [{ category: "cpu", field: "includedCooler" }],
    (build) => {
      const { cpu, cooler } = build;
      if (!cpu || !cooler) return null;
      if (!cpu.specs.includedCooler) return null;
      return {
        title: "Your processor already comes with a cooler",
        detail: `The ${cpu.name} includes one in the box. The separate cooler you've chosen will be quieter and cooler, but it isn't required — this is money you could save.`,
        parts: [cpu.partId, cooler.partId],
        fixes: [
          { kind: "remove", category: "cooler", description: "Use the included cooler instead" },
        ],
      };
    },
  ),

  advisory("NO_INCLUDED_FANS", ["case"], [{ category: "case", field: "includedFans" }], (build) => {
    const pcCase = build.case;
    if (!pcCase || pcCase.specs.includedFans > 0) return null;
    return {
      title: "This case doesn't come with any fans",
      detail: `The ${pcCase.name} ships empty. You'll need to buy at least two fans separately for airflow.`,
      parts: [pcCase.partId],
      fixes: [],
    };
  }),

  advisory(
    "CASE_AIRFLOW_RESTRICTED",
    ["case", "gpu"],
    // estimateLoad reaches ten fields across six categories; declaring only the
    // panel material and the card's draw would leave eight undeclared reads.
    [{ category: "case", field: "frontPanelMaterial" }, ...LOAD_ESTIMATE_READS],
    (build) => {
      const pcCase = build.case;
      if (!pcCase || pcCase.specs.frontPanelMaterial === "Mesh") return null;
      const { loadW } = estimateLoad(build);
      if (loadW < 400) return null;
      return {
        title: "This case may struggle to keep a powerful build cool",
        detail: `The ${pcCase.name} has a solid front panel, which restricts airflow, and this build produces around ${loadW}W of heat. Expect higher temperatures and louder fans than a mesh-front case would give.`,
        parts: [pcCase.partId],
        fixes: [
          {
            kind: "swap",
            category: "case",
            description: "Choose a case with a mesh front panel",
          },
        ],
      };
    },
  ),

  advisory(
    "CUSTOM_LOOP_UNVERIFIABLE",
    ["cooler"],
    [{ category: "cooler", field: "type" }],
    (build) => {
      const cooler = build.cooler;
      if (!cooler || cooler.specs.type !== "custom") return null;
      return {
        title: "We can't check custom water cooling for you",
        detail:
          "Custom loops are assembled from individual parts we don't track, so none of our cooling or clearance checks apply to this build. Everything else is still checked.",
        parts: [cooler.partId],
        fixes: [],
      };
    },
  ),

  advisory(
    "STORAGE_UNDERSIZED",
    ["storage"],
    [{ category: "storage", field: "capacityGb" }],
    (build) => {
      const total = build.storage.reduce((n, d) => n + d.specs.capacityGb, 0);
      if (total >= 1000) return null;
      return {
        title: "This much storage fills up fast",
        detail: `${total}GB total. Windows and a few modern games take most of that — many single games are over 100GB now. 1TB is the practical minimum for a gaming PC.`,
        parts: build.storage.map((d) => d.partId),
        fixes: [
          {
            kind: "swap",
            category: "storage",
            description: "Choose at least 1TB",
            constraints: { capacityGb: { gte: 1000 } },
          },
        ],
      };
    },
    "OPTIMIZATION",
  ),

  advisory(
    "UPGRADE_PATH_LIMITED",
    ["cpu", "motherboard"],
    [{ category: "cpu", field: "socket" }],
    (build) => {
      const { cpu, motherboard: mb } = build;
      if (!cpu || !mb) return null;
      if (!EOL_SOCKETS.includes(cpu.specs.socket)) return null;
      return {
        title: "This platform won't get newer processors",
        detail: `${cpu.specs.socket} has been replaced, so upgrading the processor later means replacing the motherboard and memory too. That's fine if you don't plan to — these parts are often much better value now.`,
        parts: [cpu.partId, mb.partId],
        fixes: [],
      };
    },
    "OPTIMIZATION",
  ),
];
