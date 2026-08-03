import { LAYOUT_READS, solveLayout } from "../layout";
import type { FieldRef, Rule, RuleResult } from "../types";

/** Distinct field references, preserving order. See rules/power.ts. */
function distinct(refs: readonly FieldRef[]): FieldRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = `${ref.category}.${ref.field}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Superseded by the three single-constraint rules on purpose. If the card
 * simply does not fit the case at all, `CLEARANCE_GPU_LENGTH` gives the clearer
 * message. This rule should speak only when each part is individually fine —
 * which is exactly the case nothing else catches.
 */
const CASE_LAYOUT_FEASIBILITY: Rule = {
  id: "CASE_LAYOUT_FEASIBILITY",
  severity: "BLOCKER",
  requires: ["case"],
  phase: "on_complete",
  supersededBy: ["RADIATOR_MOUNT_SUPPORT", "CLEARANCE_GPU_LENGTH", "RADIATOR_THICKNESS"],
  reads: [...LAYOUT_READS],
  evaluate: (build): RuleResult | null => {
    const pcCase = build.case;
    if (!pcCase) return null;
    const result = solveLayout(build);
    if (result.ok) return null;
    return {
      title: "These parts each fit, but not all at the same time",
      detail:
        `Individually every part is within the ${pcCase.name}'s limits, but there is no ` +
        `arrangement that accommodates them together. ${result.conflicts
          .map((c) => c.detail)
          .join(" ")}`,
      parts: [
        pcCase.partId,
        ...(build.gpu ? [build.gpu.partId] : []),
        ...(build.cooler ? [build.cooler.partId] : []),
      ],
      fixes: [
        { kind: "swap", category: "case", description: "Choose a larger case" },
        {
          kind: "swap",
          category: "cooler",
          description: "Choose a smaller radiator, or an air cooler",
        },
        { kind: "swap", category: "gpu", description: "Choose a shorter graphics card" },
      ],
    };
  },
};

/**
 * Only answerable once the mount is known, which is why it lives here rather
 * than with the other clearance rules.
 */
const RADIATOR_VRM_CONFLICT: Rule = {
  id: "RADIATOR_VRM_CONFLICT",
  severity: "WARNING",
  requires: ["cooler", "case", "memory"],
  reads: distinct([...LAYOUT_READS, { category: "memory", field: "heightMm" }]),
  evaluate: (build): RuleResult | null => {
    const cooler = build.cooler;
    if (!cooler) return null;
    const result = solveLayout(build);
    if (!result.ok || result.assignment.radiatorMount !== "top") return null;

    const [first, ...rest] = build.memory;
    if (!first) return null;
    const tallest = rest.reduce(
      (max, kit) => (kit.specs.heightMm > max.specs.heightMm ? kit : max),
      first,
    );
    if (tallest.specs.heightMm <= 44) return null;

    return {
      title: "A top-mounted radiator may not clear your memory",
      detail: `The ${tallest.name} is ${tallest.specs.heightMm}mm tall. Top-mounted radiators overhang the memory slots on many boards, and tall heat spreaders can foul them. Low-profile memory avoids the problem entirely.`,
      parts: [tallest.partId, cooler.partId],
      fixes: [
        {
          kind: "swap",
          category: "memory",
          description: "Choose memory under 44mm tall",
          constraints: { heightMm: { lte: 44 } },
        },
      ],
    };
  },
};

export const LAYOUT_RULES: Rule[] = [CASE_LAYOUT_FEASIBILITY, RADIATOR_VRM_CONFLICT];
