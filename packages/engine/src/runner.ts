import { confidenceOf, hasRequired } from "./build";
import { ALL_RULES } from "./rules/index";
import { COMPLETE_BUILD_CATEGORIES } from "./types";
import type { Build, Finding, Rule, Severity } from "./types";

const SEVERITY_ORDER: Record<Severity, number> = {
  BLOCKER: 0,
  WARNING: 1,
  INFO: 2,
  OPTIMIZATION: 3,
};

const UNVERIFIED_NOTE =
  "We could not confirm one of the measurements this check depends on, " +
  "so it is shown as a warning rather than a blocker. Please verify against " +
  "the manufacturer's specifications.";

/**
 * PRD section 10.1: a rule may not emit BLOCKER severity when any field it
 * reads is below VERIFIED. A false blocker destroys trust in every other
 * verdict, so the engine errs toward warning.
 */
function isFullyVerified(build: Build, rule: Rule): boolean {
  return rule.reads.every((ref) => confidenceOf(build, ref) === "VERIFIED");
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

    const downgraded = rule.severity === "BLOCKER" && !isFullyVerified(build, rule);

    findings.push({
      ruleId: rule.id,
      severity: downgraded ? "WARNING" : rule.severity,
      title: result.title,
      detail: downgraded ? `${result.detail} ${UNVERIFIED_NOTE}` : result.detail,
      parts: result.parts,
      fixes: result.fixes ?? [],
      ...(downgraded ? { downgradedFrom: "BLOCKER" as const } : {}),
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
