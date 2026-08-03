import { confidenceOf, hasRequired } from "./build";
import { ALL_RULES } from "./rules/index";
import { COMPLETE_BUILD_CATEGORIES } from "./types";
import type { Build, Confidence, Finding, Rule, Severity } from "./types";

const SEVERITY_ORDER: Record<Severity, number> = {
  BLOCKER: 0,
  WARNING: 1,
  INFO: 2,
  OPTIMIZATION: 3,
};

const CONFIDENCE_RANK: Record<Confidence, number> = {
  VERIFIED: 2,
  EXTRACTED: 1,
  INFERRED: 0,
};

/**
 * How loud a verdict may get, as an escalation scale.
 *
 * OPTIMIZATION is deliberately absent. It is advisory — a note that money could
 * be better spent — not a rung above INFO, so capping never applies to it.
 */
const ESCALATION: Record<string, number> = { INFO: 0, WARNING: 1, BLOCKER: 2 };

/**
 * The loudest severity each provenance level may produce (PRD section 10.1,
 * AGENTS.md section 4 invariants 1 and 2).
 *
 * `null` means no cap. Invariant 2 — INFERRED never exceeds INFO — was
 * previously unimplemented: gating was a single boolean that downgraded BLOCKER
 * to WARNING whenever anything was below VERIFIED, which collapsed the
 * three-level confidence model to two and let a WARNING stand on derived data.
 */
function ceilingFor(confidence: Confidence): Severity | null {
  if (confidence === "VERIFIED") return null;
  return confidence === "EXTRACTED" ? "WARNING" : "INFO";
}

function note(from: Severity, to: Severity): string {
  return `We could not confirm one of the measurements this check depends on, so it is shown as a ${to.toLowerCase()} rather than a ${from.toLowerCase()}. Please verify against the manufacturer's specifications.`;
}

/**
 * Caps a rule's severity by the weakest provenance among the fields it reads.
 *
 * **Only reads whose category is actually present count.** `confidenceOf`
 * returns INFERRED for an absent part, which is the right conservative default
 * in isolation but the wrong input here: an absent category contributes nothing
 * to the predicate, so its provenance says nothing about the verdict's quality.
 *
 * Counting it suppressed blocking verdicts for the whole time a user is
 * choosing parts. `PSU_WATTAGE_MIN` requires only `psu` but reads ten fields
 * across six other categories, so "your power supply is too small" could not be
 * a blocker until the last part was placed — inverted from useful, on the one
 * incompatibility class that damages hardware. The builder re-evaluates on
 * every mutation (PRD section 9.2 R1), so that window is the entire session.
 *
 * The care this needs: a rule whose *fault being checked* is a category's
 * absence must not have that category skipped. No rule has that shape —
 * `GRAPHICS_PRESENT` tests `build.gpu` directly and reads only `cpu` and
 * `motherboard` fields — but a future one must declare its reads accordingly.
 */
function effectiveSeverity(
  build: Build,
  rule: Rule,
): { severity: Severity; downgradedFrom?: Severity } {
  if (rule.severity === "OPTIMIZATION") return { severity: rule.severity };

  let lowest: Confidence = "VERIFIED";
  for (const ref of rule.reads) {
    if (!hasRequired(build, [ref.category])) continue;
    const found = confidenceOf(build, ref);
    if (CONFIDENCE_RANK[found] < CONFIDENCE_RANK[lowest]) lowest = found;
  }

  const cap = ceilingFor(lowest);
  if (cap === null) return { severity: rule.severity };

  const ruleLevel = ESCALATION[rule.severity] ?? 0;
  const capLevel = ESCALATION[cap] ?? 0;
  if (ruleLevel <= capLevel) return { severity: rule.severity };
  return { severity: cap, downgradedFrom: rule.severity };
}

/**
 * A rule runs only if its categories are present, and — for completeness
 * checks — only once the build is actually complete (A3).
 */
function applies(build: Build, rule: Rule): boolean {
  if (!hasRequired(build, rule.requires)) return false;
  if (rule.phase === "on_complete" && !hasRequired(build, COMPLETE_BUILD_CATEGORIES)) {
    return false;
  }
  return true;
}

/**
 * Evaluates every applicable rule. Pure: same build in, same findings out.
 *
 * Suppression (A2). When a rule declares `supersededBy`, its finding is
 * dropped if any named rule also fired — so one physical fault produces one
 * finding, not two.
 *
 * The subtlety that makes this correct: a caller may pass a SUBSET of rules,
 * and every rule test does. If a superseding rule is absent from that subset,
 * the runner still evaluates it — for suppression only, never emitting it.
 * Without this, suppression silently does nothing under subset evaluation,
 * which is exactly the shape every test uses and exactly why the previous
 * in-predicate approach hid the bug.
 */
export function evaluate(build: Build, rules: Rule[] = ALL_RULES): Finding[] {
  const requested = new Set(rules.map((r) => r.id));

  // Pull in any supersessor not already requested.
  const needed = new Set(rules.flatMap((r) => r.supersededBy ?? []));
  const suppressionOnly = ALL_RULES.filter((r) => needed.has(r.id) && !requested.has(r.id));

  const fired = new Set<string>();
  const byId = new Map<string, Rule>();
  const findings: Finding[] = [];

  for (const rule of [...rules, ...suppressionOnly]) {
    byId.set(rule.id, rule);
    if (!applies(build, rule)) continue;

    const result = rule.evaluate(build);
    if (result === null) continue;

    fired.add(rule.id);
    if (!requested.has(rule.id)) continue; // evaluated purely to suppress

    const { severity, downgradedFrom } = effectiveSeverity(build, rule);

    findings.push({
      ruleId: rule.id,
      severity,
      title: result.title,
      detail: downgradedFrom ? `${result.detail} ${note(downgradedFrom, severity)}` : result.detail,
      parts: result.parts,
      fixes: result.fixes ?? [],
      ...(downgradedFrom ? { downgradedFrom } : {}),
      ...(result.measurement ? { measurement: result.measurement } : {}),
    });
  }

  return findings
    .filter((f) => !(byId.get(f.ruleId)?.supersededBy ?? []).some((id) => fired.has(id)))
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId),
    );
}

/**
 * Evaluates a single rule. Use this in rule tests instead of
 * `evaluate(build, [rule])` — it documents that suppression and phase
 * handling are still in force (A4).
 */
export function evaluateRule(build: Build, rule: Rule): Finding[] {
  return evaluate(build, [rule]);
}
