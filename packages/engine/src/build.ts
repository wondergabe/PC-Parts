import type { Build, CategoryId, Confidence, FieldRef, PartOf } from "./types";

const LIST_SLOTS = new Set<CategoryId>(["memory", "storage"]);

function slot(build: Build, category: CategoryId): unknown {
  return (build as unknown as Record<string, unknown>)[category];
}

/** True when every listed category has at least one selected part. */
export function hasRequired(build: Build, categories: CategoryId[]): boolean {
  return categories.every((category) => {
    const value = slot(build, category);
    if (LIST_SLOTS.has(category)) return Array.isArray(value) && value.length > 0;
    return value !== undefined;
  });
}

const CONFIDENCE_RANK: Record<Confidence, number> = {
  VERIFIED: 2,
  EXTRACTED: 1,
  INFERRED: 0,
};

/**
 * Provenance of a spec field across EVERY part in the category.
 *
 * Returns the LOWEST confidence found. A build with two drives has two
 * independent provenance records, and a rule reading `storage.formFactor`
 * reads it from both — so the weakest one governs.
 *
 * Reading only the first item (A1) let a BLOCKER fire on unverified data
 * whenever the unverified part was not first in the list, which defeats the
 * gating invariant in PRD section 10.1 without any visible symptom.
 *
 * Absent parts and unrecorded fields are INFERRED — the conservative answer.
 */
export function confidenceOf(build: Build, ref: FieldRef): Confidence {
  const value = slot(build, ref.category);
  const parts = (
    Array.isArray(value) ? value : value === undefined ? [] : [value]
  ) as PartOf<unknown>[];

  if (parts.length === 0) return "INFERRED";

  let lowest: Confidence = "VERIFIED";
  for (const part of parts) {
    const record = part.confidence as Record<string, Confidence | undefined>;
    const found = record[ref.field] ?? "INFERRED";
    if (CONFIDENCE_RANK[found] < CONFIDENCE_RANK[lowest]) lowest = found;
  }
  return lowest;
}

const M2_FORM_FACTORS = new Set(["2230", "2242", "2260", "2280", "22110"]);

export function m2DriveCount(build: Build): number {
  return build.storage.filter((d) => M2_FORM_FACTORS.has(d.specs.formFactor)).length;
}

export function sataDeviceCount(build: Build): number {
  return build.storage.filter((d) => d.specs.interface.startsWith("SATA")).length;
}

/** Drives needing a physical mounting bay, split by size. */
export function bayCounts(build: Build): { small: number; large: number } {
  let small = 0;
  let large = 0;
  for (const drive of build.storage) {
    if (drive.specs.formFactor === '2.5"') small += 1;
    if (drive.specs.formFactor === '3.5"') large += 1;
  }
  return { small, large };
}
