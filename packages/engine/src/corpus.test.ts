import { describe, expect, it } from "vitest";
import { evaluate } from "./runner";
import { CORPUS } from "./testing/corpus";

/**
 * The corpus is what keeps the other eleven tasks honest. Rules get edited for
 * years; this is what proves an edit did not break a neighbour.
 *
 * Assertions are on the **exact set** of BLOCKER and WARNING findings, not
 * `toContain`. A rule that starts firing where it should not is a false
 * positive, and PRD section 6 principle 2 treats that as worse than a missed
 * warning — a `toContain` assertion would never catch it.
 */
describe("golden corpus", () => {
  it("has at least 50 cases, half of them valid builds", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(50);
    expect(CORPUS.filter((c) => c.expect.length === 0).length).toBeGreaterThanOrEqual(25);
  });

  it("gives every case a rationale", () => {
    for (const c of CORPUS) {
      expect(c.rationale.length, `${c.name} has no rationale`).toBeGreaterThan(20);
    }
  });

  it.each(CORPUS)("$name", ({ build, expect: expected }) => {
    const actual = evaluate(build)
      .filter((f) => f.severity === "BLOCKER" || f.severity === "WARNING")
      .map((f) => f.ruleId)
      .sort();
    expect(actual).toEqual([...expected].sort());
  });

  it("produces no BLOCKER on any build marked valid", () => {
    for (const c of CORPUS.filter((c) => c.expect.length === 0)) {
      const blockers = evaluate(c.build).filter((f) => f.severity === "BLOCKER");
      expect(blockers, `${c.name} produced a false blocker`).toEqual([]);
    }
  });
});
