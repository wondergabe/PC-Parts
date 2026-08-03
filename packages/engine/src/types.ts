import type {
  CategoryId,
  Cooler,
  Cpu,
  Gpu,
  Memory,
  Motherboard,
  PcCase,
  Psu,
  Storage,
} from "@anvil/schema";

/**
 * `CategoryId` is owned by P1.8 and re-exported here so engine consumers get it
 * from one place. It is not redeclared — a second copy is exactly the near
 * duplicate AGENTS.md section 6 treats as a defect.
 */
export type { CategoryId };

export type Severity = "BLOCKER" | "WARNING" | "INFO" | "OPTIMIZATION";
export type Confidence = "VERIFIED" | "EXTRACTED" | "INFERRED";

/** One selected part, with per-field provenance for confidence gating. */
export interface PartOf<S> {
  partId: string;
  /**
   * Manufacturer part number. Lives on the `parts` table, not in any
   * category's spec fields, so it is carried here rather than in `specs`.
   * CPU_BOARD_FIRMWARE_SUPPORT matches board support lists against it.
   */
  mpn: string;
  name: string;
  specs: S;
  confidence: Partial<Record<keyof S & string, Confidence>>;
}

/**
 * A build in progress. Every slot is optional — rules are skipped, never
 * failed, when their required parts are absent (PRD section 10.1).
 */
export interface Build {
  cpu?: PartOf<Cpu>;
  cooler?: PartOf<Cooler>;
  motherboard?: PartOf<Motherboard>;
  memory: PartOf<Memory>[];
  storage: PartOf<Storage>[];
  gpu?: PartOf<Gpu>;
  psu?: PartOf<Psu>;
  case?: PartOf<PcCase>;
}

/** A concrete way to resolve a finding, rendered as a one-click action by P7. */
export interface Fix {
  kind: "swap" | "remove" | "add";
  category: CategoryId;
  /** Plain-language instruction, e.g. "Choose a cooler under 160mm tall". */
  description: string;
  /**
   * Field constraints P7 applies to the catalog to find real replacements.
   *
   * Each key names the **scalar the rule actually compared**, so the constraint
   * is directly runnable as a query. Where that scalar lives inside a `json`
   * field, address it with a dotted path — `"dimensionsMm.width"`, not
   * `"dimensionsMm"`. A numeric `lte` against an enclosing object is not a
   * query anything can run, and because this is a `Record<string, …>` the type
   * system will not catch it.
   */
  constraints?: Record<string, { lte?: number; gte?: number; oneOf?: string[] }>;
}

export interface FieldRef {
  category: CategoryId;
  field: string;
}

/**
 * A one-axis physical clearance, in whole millimetres.
 *
 * Carried structurally so a diagram can draw exactly what the predicate
 * compared. The alternative — parsing the numbers back out of `detail` — makes
 * the drawing disagree with the verdict the first time a message is reworded,
 * and a diagram that contradicts the finding beside it is worse than none.
 */
export interface ClearanceMeasurement {
  kind: "clearance";
  /** The dimension of the part being fitted. */
  actualMm: number;
  /** The largest value that fits. */
  limitMm: number;
  /** `actualMm - limitMm`. Always positive: the rule only fires on an overrun. */
  overrunMm: number;
  /** Axis labels, so a renderer never has to infer them from the rule id. */
  actualLabel: string;
  limitLabel: string;
}

/** Structured operands behind a finding. A union, so other kinds can be added. */
export type Measurement = ClearanceMeasurement;

export interface Finding {
  ruleId: string;
  severity: Severity;
  /** Plain language, no jargon. Shown as the headline. */
  title: string;
  /** Exact numbers and the reason. Shown in the expandable detail. */
  detail: string;
  parts: string[];
  fixes: Fix[];
  /** Set when confidence gating reduced the severity (PRD section 10.1). */
  downgradedFrom?: Severity;
  /** The operands the predicate compared, where they are worth drawing. */
  measurement?: Measurement;
}

/** What a rule returns when it fires. `null` means the check passed. */
export interface RuleResult {
  title: string;
  detail: string;
  parts: string[];
  fixes?: Fix[];
  /** Present only where the comparison is a scalar worth drawing. */
  measurement?: Measurement;
}

/**
 * When a rule runs.
 * - "always": on every build mutation, including partial builds.
 * - "on_complete": only when every required category is filled. Completeness
 *   checks must not shout at a user who has selected one part (A3).
 */
export type RulePhase = "always" | "on_complete";

export interface Rule {
  id: string;
  severity: Severity;
  /** The rule is skipped unless every listed category is present. */
  requires: CategoryId[];
  /** Every spec field read. Drives confidence gating and the P3 coverage gate. */
  reads: FieldRef[];
  /** Defaults to "always". */
  phase?: RulePhase;
  /**
   * Rule IDs that own the same underlying fault more specifically. If any of
   * them fires, this rule's finding is dropped by the runner (A2).
   *
   * This MUST be declared here rather than implemented as an early `return
   * null` inside the predicate. A predicate cannot know whether the owning
   * rule fired, and self-suppression silently breaks whenever `evaluate` is
   * called with a subset of rules — which is how every rule test calls it.
   */
  supersededBy?: string[];
  evaluate: (build: Build) => RuleResult | null;
}

/**
 * Categories that must be present for a build to count as complete.
 *
 * `gpu` is deliberately excluded: it is conditionally optional when the CPU
 * has integrated graphics. Including it would mean a GPU-less build never
 * counts as complete, so `GRAPHICS_PRESENT` — the very rule that exists to
 * check that case — could never fire.
 */
export const COMPLETE_BUILD_CATEGORIES: CategoryId[] = [
  "cpu",
  "cooler",
  "motherboard",
  "memory",
  "storage",
  "psu",
  "case",
];
