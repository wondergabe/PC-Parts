import { bayCounts } from "./build";
import type { Build, FieldRef } from "./types";

export type MountPosition = "top" | "front" | "side" | "bottom" | "rear";

export interface Assignment {
  /** Where the radiator goes, or null when there is no radiator. */
  radiatorMount: MountPosition | null;
  /** Whether front fan positions remain available after the assignment. */
  frontFansUsable: boolean;
  /** The GPU length limit that actually applies given the assignment. */
  gpuLengthLimitMm: number;
  /** Drives that can stay in removable cages under this assignment. */
  drivesInCages: number;
}

export interface Conflict {
  kind: "gpu_vs_radiator" | "drives_vs_radiator" | "no_mount";
  detail: string;
}

export type Feasibility =
  | { ok: true; assignment: Assignment }
  | { ok: false; conflicts: Conflict[] };

/**
 * Every spec field `solveLayout` touches, transitively.
 *
 * Any rule that calls it must spread this into its own `reads` — the same
 * contract as `LOAD_ESTIMATE_READS`. Both layout rules call the solver, so
 * both reach all eleven of these fields regardless of what they appear to
 * consult, and an undeclared read silently bypasses confidence gating.
 */
export const LAYOUT_READS: readonly FieldRef[] = [
  { category: "case", field: "radiatorSupport" },
  { category: "case", field: "maxGpuLengthMm" },
  { category: "case", field: "maxGpuLengthWithFrontFanMm" },
  { category: "case", field: "bays35" },
  { category: "case", field: "cagesBlockFrontRadiator" },
  { category: "gpu", field: "lengthMm" },
  { category: "cooler", field: "type" },
  { category: "cooler", field: "radiatorSizeMm" },
  { category: "cooler", field: "radiatorThicknessMm" },
  { category: "cooler", field: "fanThicknessMm" },
  { category: "storage", field: "formFactor" },
];

/**
 * Mounts are tried in this order because it is the order that preserves the
 * most other options. A top-mounted radiator leaves the front clear; a
 * front-mounted one costs GPU length and possibly the drive cages.
 */
const MOUNT_PREFERENCE: MountPosition[] = ["top", "rear", "side", "bottom", "front"];

/**
 * Assigns space-competing components to actual case positions.
 *
 * Every other rule in this engine checks one constraint against one case
 * maximum, and physical space does not work that way. A 340mm card passes
 * `CLEARANCE_GPU_LENGTH` against a 360mm limit; a 360mm radiator passes
 * `RADIATOR_MOUNT_SUPPORT` because the case has a front mount; two 3.5" drives
 * pass `DRIVE_BAY_COUNT`. Each rule says yes, and the build cannot be
 * assembled — the front radiator occupies the space the card needs and the
 * cage occupies what is left.
 *
 * That fault is not in any single constraint, so no additional rule can catch
 * it. This is the only place independent case maxima are composed.
 */
export function solveLayout(build: Build): Feasibility {
  const pcCase = build.case;
  if (pcCase === undefined) {
    return {
      ok: true,
      assignment: {
        radiatorMount: null,
        frontFansUsable: true,
        gpuLengthLimitMm: Number.POSITIVE_INFINITY,
        drivesInCages: 0,
      },
    };
  }

  const specs = pcCase.specs;
  const { large } = bayCounts(build);
  const gpuLength = build.gpu?.specs.lengthMm ?? 0;
  const cooler = build.cooler;

  if (cooler === undefined || cooler.specs.type !== "aio") {
    return {
      ok: true,
      assignment: {
        radiatorMount: null,
        frontFansUsable: true,
        gpuLengthLimitMm: specs.maxGpuLengthMm,
        drivesInCages: large,
      },
    };
  }

  const size = String(cooler.specs.radiatorSizeMm);
  const stack = cooler.specs.radiatorThicknessMm + cooler.specs.fanThicknessMm;
  const conflicts: Conflict[] = [];

  // `radiatorSupport` is a relation array of { position, sizes, maxThicknessMm }
  // whose sizes are strings, not an object keyed by position with numeric sizes.
  const candidates = MOUNT_PREFERENCE.filter((position) =>
    specs.radiatorSupport.some(
      (mount) =>
        mount.position === position &&
        mount.sizes.some((s) => s === size) &&
        stack <= mount.maxThicknessMm,
    ),
  );

  if (candidates.length === 0) {
    return {
      ok: false,
      conflicts: [
        {
          kind: "no_mount",
          detail: `No mount in the ${pcCase.name} takes a ${size}mm radiator ${stack}mm thick.`,
        },
      ],
    };
  }

  for (const position of candidates) {
    const front = position === "front";
    const gpuLimit = front ? specs.maxGpuLengthWithFrontFanMm : specs.maxGpuLengthMm;

    if (gpuLength > gpuLimit) {
      conflicts.push({
        kind: "gpu_vs_radiator",
        detail:
          `With the radiator at the ${position}, the ${pcCase.name} fits a card up to ` +
          `${gpuLimit}mm, but this one is ${gpuLength}mm.`,
      });
      continue;
    }

    // A front radiator usually needs the removable drive cages out.
    const cagesRemoved = front && specs.cagesBlockFrontRadiator;
    const cageCapacity = cagesRemoved ? 0 : specs.bays35;
    if (large > cageCapacity) {
      conflicts.push({
        kind: "drives_vs_radiator",
        detail:
          `Mounting the radiator at the ${position} means removing the drive cages, ` +
          `leaving room for ${cageCapacity} 3.5" drives — this build has ${large}.`,
      });
      continue;
    }

    return {
      ok: true,
      assignment: {
        radiatorMount: position,
        frontFansUsable: !front,
        gpuLengthLimitMm: gpuLimit,
        drivesInCages: cagesRemoved ? 0 : large,
      },
    };
  }

  // A failed candidate records why rather than returning immediately, so when
  // nothing works the user sees what each option cost, not just that it failed.
  return { ok: false, conflicts };
}
