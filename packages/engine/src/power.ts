import { m2DriveCount, sataDeviceCount } from "./build";
import type { Build, FieldRef } from "./types";

/**
 * Every field `estimateTransientPeakW` touches.
 *
 * Deliberately **separate** from `LOAD_ESTIMATE_READS` rather than folded into
 * it. `LOAD_ESTIMATE_READS` is spread into PSU_WATTAGE_MIN, which is a BLOCKER.
 * `transientMultiplier` is not a figure manufacturers publish, so it will
 * usually sit below VERIFIED — and adding it to the load set would gate the
 * engine's headline power check on it, silently downgrading that BLOCKER to a
 * WARNING on nearly every build. A rule that only needs the sustained load must
 * not inherit the confidence of a field it never reads.
 */
export const TRANSIENT_ESTIMATE_READS: readonly FieldRef[] = [
  { category: "gpu", field: "tbpW" },
  { category: "gpu", field: "transientMultiplier" },
];

/**
 * The momentary peak a graphics card can pull, in watts. `null` when the build
 * has no card — not `0`, which would read as "measured, and it draws nothing".
 */
export function estimateTransientPeakW(build: Build): number | null {
  const { gpu } = build;
  if (!gpu) return null;
  return Math.round(gpu.specs.tbpW * gpu.specs.transientMultiplier);
}

/**
 * Every spec field `estimateLoad` touches, transitively.
 *
 * Any rule that calls it **must spread this into its own `reads`**. AGENTS.md
 * section 4 invariant 4 requires `reads` to list every field the predicate
 * actually accesses, and an undeclared read bypasses confidence gating
 * silently — the rule keeps emitting BLOCKER on data the gate never checked.
 * A read set hidden behind a helper call is the easiest way to introduce one,
 * so it lives here, next to the function it describes, rather than being
 * copied into each rule and drifting.
 */
export const LOAD_ESTIMATE_READS: readonly FieldRef[] = [
  { category: "cpu", field: "pptW" },
  { category: "gpu", field: "tbpW" },
  { category: "gpu", field: "recommendedPsuW" },
  { category: "memory", field: "moduleCount" },
  { category: "storage", field: "formFactor" },
  { category: "storage", field: "interface" },
  { category: "case", field: "includedFans" },
  { category: "cooler", field: "fanCount" },
  { category: "cooler", field: "type" },
  { category: "motherboard", field: "chipset" },
];

export interface PowerEstimate {
  /** Estimated sustained system draw under full load, in watts. */
  loadW: number;
  /** Smallest standard PSU that satisfies both the 1.4x rule and the GPU's floor. */
  recommendedPsuW: number;
  /** Per-component contribution. Rendered as the live wattage meter (PRD section 15.4). */
  breakdown: Record<string, number>;
}

export const STANDARD_WATTAGES: readonly number[] = [
  450, 500, 550, 600, 650, 700, 750, 850, 1000, 1200, 1300, 1600,
];

const HIGH_END_CHIPSETS = ["X870", "X670", "X570", "Z890", "Z790", "Z690", "TRX"];
const ENTRY_CHIPSETS = ["A620", "A520", "H610", "H510", "B550"];

/** PRD section 10.3: 30–50W by chipset tier. */
function motherboardBaseW(build: Build): number {
  const chipset = build.motherboard?.specs.chipset;
  if (chipset === undefined) return 0;
  if (HIGH_END_CHIPSETS.some((c) => chipset.startsWith(c))) return 50;
  if (ENTRY_CHIPSETS.some((c) => chipset.startsWith(c))) return 30;
  return 40;
}

/** Every fan drawing power: case fans plus whatever ships on the cooler. */
export function fanCount(build: Build): number {
  return (build.case?.specs.includedFans ?? 0) + (build.cooler?.specs.fanCount ?? 0);
}

/**
 * Smallest standard wattage at or above `required`.
 *
 * A14: this previously fell back to the largest standard size, so a build
 * needing 2000W was told 1600W — an unsafe number presented as a
 * recommendation. Beyond the standard range it now rounds up to the next
 * 100W instead of capping. A recommendation that cannot be met should be
 * visibly out of range, not quietly wrong.
 */
function nextStandardWattage(required: number): number {
  return STANDARD_WATTAGES.find((w) => w >= required) ?? Math.ceil(required / 100) * 100;
}

/**
 * Estimates system power draw. Pure and total — a partial build yields a
 * partial estimate rather than throwing, because the builder calls this on
 * every mutation including the very first one (PRD section 9.2 R1).
 */
export function estimateLoad(build: Build): PowerEstimate {
  const moduleCount = build.memory.reduce((n, kit) => n + kit.specs.moduleCount, 0);

  const breakdown: Record<string, number> = {
    cpu: build.cpu?.specs.pptW ?? 0,
    gpu: build.gpu?.specs.tbpW ?? 0,
    memory: moduleCount * 3,
    storage: m2DriveCount(build) * 8 + sataDeviceCount(build) * 5,
    fans: fanCount(build) * 2,
    pump: build.cooler?.specs.type === "aio" ? 10 : 0,
    motherboard: motherboardBaseW(build),
    overhead: 15,
  };

  const loadW = Object.values(breakdown).reduce((a, b) => a + b, 0);

  const recommendedPsuW = nextStandardWattage(
    Math.max(build.gpu?.specs.recommendedPsuW ?? 0, Math.ceil(loadW * 1.4)),
  );

  return { loadW, recommendedPsuW, breakdown };
}
