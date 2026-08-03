import type { PcCase } from "@anvil/schema";
import type { Build, PartOf, Rule, RuleResult } from "../types";

type RadiatorMount = PcCase["radiatorSupport"][number];

/**
 * Case mounts whose size list includes this radiator.
 *
 * `radiatorSupport` is a relation — an array of `{ position, sizes,
 * maxThicknessMm }` — not an object keyed by position. The plan's
 * `Object.entries(support)` assumed otherwise and did not compile.
 */
function mountsFor(pcCase: PartOf<PcCase>, sizeMm: number): RadiatorMount[] {
  return pcCase.specs.radiatorSupport.filter((mount) => mount.sizes.includes(sizeMm));
}

/** Every radiator size the case can mount anywhere, ascending. */
function supportedSizes(pcCase: PartOf<PcCase>): number[] {
  const sizes = pcCase.specs.radiatorSupport.flatMap((mount) => mount.sizes);
  return [...new Set(sizes)].sort((a, b) => a - b);
}

const FORM_FACTOR_MB_CASE: Rule = {
  id: "FORM_FACTOR_MB_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "formFactor" },
    { category: "case", field: "motherboardSupport" },
  ],
  evaluate: (build): RuleResult | null => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    const supported = pcCase.specs.motherboardSupport;
    if (supported.includes(mb.specs.formFactor)) return null;
    return {
      title: "This motherboard is the wrong size for this case",
      detail:
        `The ${mb.name} is ${mb.specs.formFactor}, but the ${pcCase.name} only fits ` +
        `${supported.join(", ")} boards.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a ${supported.join(" or ")} motherboard`,
          constraints: { formFactor: { oneOf: [...supported] } },
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case that fits ${mb.specs.formFactor} boards`,
          constraints: { motherboardSupport: { oneOf: [mb.specs.formFactor] } },
        },
      ],
    };
  },
};

const MB_DIMENSIONS_CASE: Rule = {
  id: "MB_DIMENSIONS_CASE",
  severity: "BLOCKER",
  requires: ["motherboard", "case"],
  reads: [
    { category: "motherboard", field: "dimensionsMm" },
    { category: "case", field: "maxMotherboardWidthMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const { motherboard: mb, case: pcCase } = build;
    if (!mb || !pcCase) return null;
    // A16: `width` is the edge along the rear I/O panel; `depth` runs from
    // the rear panel toward the front of the case. Defined once here and in
    // the schema so the comparison cannot silently use the wrong axis.
    const width = mb.specs.dimensionsMm.width;
    const limit = pcCase.specs.maxMotherboardWidthMm;
    if (width <= limit) return null;
    return {
      title: "This motherboard is too wide for this case",
      detail:
        `The ${mb.name} is ${width}mm wide, but the ${pcCase.name} allows ${limit}mm — ` +
        `${width - limit}mm too wide. Boards of the same named size vary in width.`,
      parts: [mb.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "motherboard",
          description: `Choose a motherboard no wider than ${limit}mm`,
          // Dotted path: the comparison was against the `width` scalar inside
          // the `dimensionsMm` json field, so that is what P7 must query on.
          constraints: { "dimensionsMm.width": { lte: limit } },
        },
      ],
    };
  },
};

const CLEARANCE_GPU_LENGTH: Rule = {
  id: "CLEARANCE_GPU_LENGTH",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const limit = pcCase.specs.maxGpuLengthMm;
    if (gpu.specs.lengthMm <= limit) return null;
    return {
      title: "This graphics card is too long for this case",
      detail:
        `The ${gpu.name} is ${gpu.specs.lengthMm}mm long, but the ${pcCase.name} fits ` +
        `${limit}mm — ${gpu.specs.lengthMm - limit}mm too long.`,
      parts: [gpu.partId, pcCase.partId],
      measurement: {
        kind: "clearance",
        actualMm: gpu.specs.lengthMm,
        limitMm: limit,
        overrunMm: gpu.specs.lengthMm - limit,
        actualLabel: "Card length",
        limitLabel: "Case clearance",
      },
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card shorter than ${limit}mm`,
          constraints: { lengthMm: { lte: limit } },
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case fitting ${gpu.specs.lengthMm}mm cards`,
          constraints: { maxGpuLengthMm: { gte: gpu.specs.lengthMm } },
        },
      ],
    };
  },
};

const GPU_LENGTH_WITH_FANS: Rule = {
  id: "GPU_LENGTH_WITH_FANS",
  severity: "WARNING",
  requires: ["gpu", "case"],
  supersededBy: ["CLEARANCE_GPU_LENGTH"],
  reads: [
    { category: "gpu", field: "lengthMm" },
    { category: "case", field: "maxGpuLengthMm" },
    { category: "case", field: "maxGpuLengthWithFrontFanMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const { maxGpuLengthMm: hard, maxGpuLengthWithFrontFanMm: soft } = pcCase.specs;
    // The "doesn't fit at all" case is owned by CLEARANCE_GPU_LENGTH via
    // supersededBy — not by an early return here, which cannot know whether
    // that rule actually fired (A2).
    if (gpu.specs.lengthMm > hard) return null;
    if (gpu.specs.lengthMm <= soft) return null;
    return {
      title: "This graphics card fits, but not with front fans installed",
      detail:
        `The ${gpu.name} is ${gpu.specs.lengthMm}mm. The ${pcCase.name} fits ${hard}mm with ` +
        `the front empty, but only ${soft}mm once front fans or a radiator are fitted.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card shorter than ${soft}mm to keep front cooling`,
          constraints: { lengthMm: { lte: soft } },
        },
      ],
    };
  },
};

const CLEARANCE_GPU_SLOTS: Rule = {
  id: "CLEARANCE_GPU_SLOTS",
  severity: "BLOCKER",
  requires: ["gpu", "case"],
  reads: [
    { category: "gpu", field: "slotWidth" },
    { category: "case", field: "maxGpuThicknessSlots" },
  ],
  evaluate: (build): RuleResult | null => {
    const { gpu, case: pcCase } = build;
    if (!gpu || !pcCase) return null;
    const limit = pcCase.specs.maxGpuThicknessSlots;
    if (gpu.specs.slotWidth <= limit) return null;
    return {
      title: "This graphics card is too thick for this case",
      detail:
        `The ${gpu.name} takes up ${gpu.specs.slotWidth} slots, but the ${pcCase.name} ` +
        `allows ${limit}.`,
      parts: [gpu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "gpu",
          description: `Choose a card of ${limit} slots or fewer`,
          constraints: { slotWidth: { lte: limit } },
        },
      ],
    };
  },
};

const CLEARANCE_COOLER_HEIGHT: Rule = {
  id: "CLEARANCE_COOLER_HEIGHT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "heightMm" },
    { category: "case", field: "maxCoolerHeightMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    // An AIO's height describes the pump block, not a tower — not a clearance risk.
    if (cooler.specs.type !== "air") return null;
    const limit = pcCase.specs.maxCoolerHeightMm;
    if (cooler.specs.heightMm <= limit) return null;
    return {
      title: "This cooler is too tall for this case",
      detail:
        `The ${cooler.name} is ${cooler.specs.heightMm}mm tall, but the ${pcCase.name} fits ` +
        `${limit}mm — ${cooler.specs.heightMm - limit}mm too tall. The side panel won't close.`,
      parts: [cooler.partId, pcCase.partId],
      measurement: {
        kind: "clearance",
        actualMm: cooler.specs.heightMm,
        limitMm: limit,
        overrunMm: cooler.specs.heightMm - limit,
        actualLabel: "Cooler height",
        limitLabel: "Case clearance",
      },
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } },
        },
        {
          kind: "swap",
          category: "case",
          description: `Choose a case fitting ${cooler.specs.heightMm}mm coolers`,
          constraints: { maxCoolerHeightMm: { gte: cooler.specs.heightMm } },
        },
      ],
    };
  },
};

const RADIATOR_MOUNT_SUPPORT: Rule = {
  id: "RADIATOR_MOUNT_SUPPORT",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "case", field: "radiatorSupport" },
  ],
  evaluate: (build): RuleResult | null => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    if (cooler.specs.type !== "aio") return null;
    const size = cooler.specs.radiatorSizeMm;
    if (mountsFor(pcCase, size).length > 0) return null;
    const available = supportedSizes(pcCase);
    return {
      title: "This cooler's radiator won't mount in this case",
      detail:
        `The ${cooler.name} has a ${size}mm radiator, but the ${pcCase.name} only takes ` +
        `${available.join("mm, ")}mm radiators.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler with a ${available.join("mm or ")}mm radiator`,
          constraints: { radiatorSizeMm: { oneOf: available.map(String) } },
        },
      ],
    };
  },
};

const RADIATOR_THICKNESS: Rule = {
  id: "RADIATOR_THICKNESS",
  severity: "BLOCKER",
  requires: ["cooler", "case"],
  supersededBy: ["RADIATOR_MOUNT_SUPPORT"],
  reads: [
    { category: "cooler", field: "type" },
    { category: "cooler", field: "radiatorSizeMm" },
    { category: "cooler", field: "radiatorThicknessMm" },
    { category: "cooler", field: "fanThicknessMm" },
    { category: "case", field: "radiatorSupport" },
  ],
  evaluate: (build): RuleResult | null => {
    const { cooler, case: pcCase } = build;
    if (!cooler || !pcCase) return null;
    if (cooler.specs.type !== "aio") return null;
    const mounts = mountsFor(pcCase, cooler.specs.radiatorSizeMm);
    // "No mount at all" is owned by RADIATOR_MOUNT_SUPPORT via supersededBy.
    if (mounts.length === 0) return null;
    const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
    // A12: only mounts that actually accept this radiator size are considered.
    // Whether a mount is usable once drives and a front fan are also fitted is
    // a composition question, and Task 10 owns it — independent case maxima do
    // not compose.
    const best = Math.max(...mounts.map((mount) => mount.maxThicknessMm));
    if (stack <= best) return null;
    return {
      title: "This radiator is too thick to fit with its fans",
      detail:
        `The ${cooler.name}'s radiator is ${cooler.specs.radiatorThicknessMm}mm plus ` +
        `${cooler.specs.fanThicknessMm}mm of fans, ${stack}mm total. The deepest mount in the ` +
        `${pcCase.name} allows ${best}mm — ${stack - best}mm too thick.`,
      parts: [cooler.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "cooler",
          description: `Choose a cooler whose radiator and fans total under ${best}mm`,
          constraints: { radiatorThicknessMm: { lte: best - cooler.specs.fanThicknessMm } },
        },
      ],
    };
  },
};

const CLEARANCE_PSU_LENGTH: Rule = {
  id: "CLEARANCE_PSU_LENGTH",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "lengthMm" },
    { category: "case", field: "maxPsuLengthMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const { psu, case: pcCase } = build;
    if (!psu || !pcCase) return null;
    const limit = pcCase.specs.maxPsuLengthMm;
    if (psu.specs.lengthMm <= limit) return null;
    return {
      title: "This power supply is too long for this case",
      detail:
        `The ${psu.name} is ${psu.specs.lengthMm}mm long, but the ${pcCase.name} allows ` +
        `${limit}mm — ${psu.specs.lengthMm - limit}mm too long.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a supply under ${limit}mm long`,
          constraints: { lengthMm: { lte: limit } },
        },
      ],
    };
  },
};

const PSU_FORM_FACTOR: Rule = {
  id: "PSU_FORM_FACTOR",
  severity: "BLOCKER",
  requires: ["psu", "case"],
  reads: [
    { category: "psu", field: "formFactor" },
    { category: "case", field: "psuFormFactorSupport" },
  ],
  evaluate: (build): RuleResult | null => {
    const { psu, case: pcCase } = build;
    if (!psu || !pcCase) return null;
    const supported = pcCase.specs.psuFormFactorSupport;
    if (supported.includes(psu.specs.formFactor)) return null;
    // A10: SFX and SFX-L supplies ship with an ATX adapter bracket, so they
    // mount in any ATX bay. Only the impossible direction blocks — a
    // full-size ATX supply will not fit an SFX-only case.
    const isSmallForm = psu.specs.formFactor === "SFX" || psu.specs.formFactor === "SFX-L";
    if (supported.includes("ATX") && isSmallForm) return null;
    return {
      title: "This power supply is the wrong shape for this case",
      detail:
        `The ${psu.name} is ${psu.specs.formFactor}, but the ${pcCase.name} takes ` +
        `${supported.join(" or ")} supplies.`,
      parts: [psu.partId, pcCase.partId],
      fixes: [
        {
          kind: "swap",
          category: "psu",
          description: `Choose a ${supported.join(" or ")} supply`,
          constraints: { formFactor: { oneOf: [...supported] } },
        },
      ],
    };
  },
};

// A8: downgraded from BLOCKER. Tower coolers let you raise the fan, trading
// memory clearance against total cooler height, so a strict comparison
// produces false blockers on builds that assemble fine.
const MEM_MODULE_HEIGHT: Rule = {
  id: "MEM_MODULE_HEIGHT",
  severity: "WARNING",
  requires: ["memory", "cooler"],
  reads: [
    { category: "memory", field: "heightMm" },
    { category: "cooler", field: "ramClearanceHeightLimitMm" },
  ],
  evaluate: (build): RuleResult | null => {
    const cooler = build.cooler;
    if (!cooler) return null;
    const limit = cooler.specs.ramClearanceHeightLimitMm;
    // null means the cooler doesn't overhang the memory slots at all.
    if (limit === null) return null;
    const [first, ...rest] = build.memory;
    if (!first) return null;
    const tallest = rest.reduce(
      (max, kit) => (kit.specs.heightMm > max.specs.heightMm ? kit : max),
      first,
    );
    if (tallest.specs.heightMm <= limit) return null;
    return {
      title: "Your memory is too tall to fit under the cooler",
      detail:
        `The ${tallest.name} is ${tallest.specs.heightMm}mm tall, but the ${cooler.name} ` +
        `only clears ${limit}mm over the memory slots — ${tallest.specs.heightMm - limit}mm too tall.`,
      parts: [tallest.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: `Choose memory under ${limit}mm tall`,
          constraints: { heightMm: { lte: limit } },
        },
        {
          kind: "swap",
          category: "cooler",
          description: "Choose a cooler that clears the memory slots",
        },
      ],
    };
  },
};

// CASE_EXPANSION_SLOTS deliberately absent (A9). With the GPU as the only
// expansion card in the MVP catalogue it re-checked exactly what
// CLEARANCE_GPU_SLOTS already checks, producing two findings for one fault.
// It returns when capture and sound cards become categories.
export const CLEARANCE_RULES: Rule[] = [
  FORM_FACTOR_MB_CASE,
  MB_DIMENSIONS_CASE,
  CLEARANCE_GPU_LENGTH,
  GPU_LENGTH_WITH_FANS,
  CLEARANCE_GPU_SLOTS,
  CLEARANCE_COOLER_HEIGHT,
  RADIATOR_MOUNT_SUPPORT,
  RADIATOR_THICKNESS,
  CLEARANCE_PSU_LENGTH,
  PSU_FORM_FACTOR,
  MEM_MODULE_HEIGHT,
];
