// SPIKE — throwaway. Deleted when P0 closes. No tests, no abstraction.
//
// Derives the BLOCKER-relevant spec field set from ALL_RULES rather than
// guessing it. P2 note 4: "`reads` is a machine-readable verification priority
// list." This is that list.
//
// Run: pnpm spike:fields

import { ALL_RULES } from "../packages/engine/src/rules/index";
import type { Severity } from "../packages/engine/src/types";

const RANK: Record<Severity, number> = {
  BLOCKER: 3,
  WARNING: 2,
  INFO: 1,
  OPTIMIZATION: 0,
};

interface FieldStat {
  category: string;
  field: string;
  highest: Severity;
  blockerRules: string[];
  allRules: string[];
}

const byKey = new Map<string, FieldStat>();

for (const rule of ALL_RULES) {
  for (const ref of rule.reads) {
    const key = `${ref.category}.${ref.field}`;
    let stat = byKey.get(key);
    if (!stat) {
      stat = {
        category: ref.category,
        field: ref.field,
        highest: "OPTIMIZATION",
        blockerRules: [],
        allRules: [],
      };
      byKey.set(key, stat);
    }
    if (RANK[rule.severity] > RANK[stat.highest]) stat.highest = rule.severity;
    if (rule.severity === "BLOCKER" && !stat.blockerRules.includes(rule.id)) {
      stat.blockerRules.push(rule.id);
    }
    if (!stat.allRules.includes(rule.id)) stat.allRules.push(rule.id);
  }
}

const stats = [...byKey.values()].sort((a, b) => {
  if (a.category !== b.category) return a.category.localeCompare(b.category);
  return b.blockerRules.length - a.blockerRules.length || a.field.localeCompare(b.field);
});

const blocker = stats.filter((s) => s.highest === "BLOCKER");

// --- CSV: the artefact Task 5 times against -----------------------------------

const rows = [
  "category,field,highest_severity,blocker_rule_count,total_rule_count,blocker_rules",
  ...stats.map((s) =>
    [
      s.category,
      s.field,
      s.highest,
      String(s.blockerRules.length),
      String(s.allRules.length),
      `"${s.blockerRules.join(" ")}"`,
    ].join(","),
  ),
];

// --- Summary to stdout --------------------------------------------------------

const bySeverity = new Map<Severity, number>();
for (const s of stats) bySeverity.set(s.highest, (bySeverity.get(s.highest) ?? 0) + 1);

const byCategory = new Map<string, { total: number; blocker: number }>();
for (const s of stats) {
  const c = byCategory.get(s.category) ?? { total: 0, blocker: 0 };
  c.total += 1;
  if (s.highest === "BLOCKER") c.blocker += 1;
  byCategory.set(s.category, c);
}

console.log(`rules: ${ALL_RULES.length}`);
console.log(`distinct fields read: ${stats.length}`);
console.log(`BLOCKER-relevant fields: ${blocker.length}`);
console.log("");
console.log("highest severity a field can produce:");
for (const sev of ["BLOCKER", "WARNING", "INFO", "OPTIMIZATION"] as Severity[]) {
  console.log(`  ${sev.padEnd(13)} ${bySeverity.get(sev) ?? 0}`);
}
console.log("");
console.log("per category (blocker-relevant / total fields read):");
for (const [cat, c] of [...byCategory].sort((a, b) => b[1].blocker - a[1].blocker)) {
  console.log(`  ${cat.padEnd(13)} ${String(c.blocker).padStart(2)} / ${c.total}`);
}
console.log("");
console.log("BLOCKER-relevant fields, per category — this is the Task 5 checklist:");
let current = "";
for (const s of blocker) {
  if (s.category !== current) {
    current = s.category;
    console.log(`\n  ${current}`);
  }
  console.log(`    ${s.field.padEnd(28)} ${s.blockerRules.length} blocker rule(s)`);
}

await (await import("node:fs/promises")).writeFile("spike/blocker-fields.csv", `${rows.join("\n")}\n`);
console.log("\nwrote spike/blocker-fields.csv");
