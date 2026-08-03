import { describe, expect, it } from "vitest";
import { ALL_RULES } from "./rules/index";
import { evaluate, evaluateRule } from "./runner";
import { aBuild, unverify } from "./testing/fixtures";
import type { Rule } from "./types";

const alwaysFails = (id: string, severity: Rule["severity"]): Rule => ({
  id,
  severity,
  requires: ["cpu"],
  reads: [{ category: "cpu", field: "socket" }],
  evaluate: () => ({ title: "t", detail: "d", parts: ["cpu-1"] }),
});

const needsGpu: Rule = {
  id: "NEEDS_GPU",
  severity: "BLOCKER",
  requires: ["gpu"],
  reads: [{ category: "gpu", field: "lengthMm" }],
  evaluate: () => ({ title: "t", detail: "d", parts: [] }),
};

describe("evaluate", () => {
  it("skips rules whose required categories are absent", () => {
    expect(evaluate(aBuild({ gpu: undefined }), [needsGpu])).toEqual([]);
  });

  it("runs rules whose requirements are met", () => {
    expect(evaluate(aBuild(), [needsGpu])).toHaveLength(1);
  });

  it("omits rules that pass", () => {
    const passes: Rule = { ...needsGpu, id: "PASSES", evaluate: () => null };
    expect(evaluate(aBuild(), [passes])).toEqual([]);
  });

  it("orders findings by severity", () => {
    const rules = [
      alwaysFails("A", "INFO"),
      alwaysFails("B", "BLOCKER"),
      alwaysFails("C", "OPTIMIZATION"),
      alwaysFails("D", "WARNING"),
    ];
    expect(evaluate(aBuild(), rules).map((f) => f.severity)).toEqual([
      "BLOCKER",
      "WARNING",
      "INFO",
      "OPTIMIZATION",
    ]);
  });

  it("breaks severity ties on ruleId so the order is stable", () => {
    const rules = [alwaysFails("Z", "INFO"), alwaysFails("A", "INFO")];
    expect(evaluate(aBuild(), rules).map((f) => f.ruleId)).toEqual(["A", "Z"]);
  });

  it("downgrades BLOCKER to WARNING when a field it reads is unverified", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu as NonNullable<typeof build.cpu>, "socket");
    const [finding] = evaluate(build, [alwaysFails("X", "BLOCKER")]);
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.downgradedFrom).toBe("BLOCKER");
    expect(finding?.detail).toContain("could not confirm");
  });

  it("does not downgrade non-BLOCKER severities", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu as NonNullable<typeof build.cpu>, "socket");
    const [finding] = evaluate(build, [alwaysFails("X", "WARNING")]);
    expect(finding?.severity).toBe("WARNING");
    expect(finding?.downgradedFrom).toBeUndefined();
  });

  it("defaults fixes to an empty array", () => {
    expect(evaluate(aBuild(), [alwaysFails("X", "INFO")])[0]?.fixes).toEqual([]);
  });

  it("is deterministic", () => {
    const build = aBuild();
    expect(evaluate(build)).toEqual(evaluate(build));
  });
});

// A2 — suppression must be runner metadata, not an early return inside a
// predicate. These tests are the regression net for the bug that made every
// rule test structurally misleading.
describe("supersededBy", () => {
  const owner: Rule = {
    id: "OWNER",
    severity: "BLOCKER",
    requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    evaluate: () => ({ title: "owner", detail: "d", parts: [] }),
  };
  const ownerSilent: Rule = { ...owner, evaluate: () => null };
  const dependent: Rule = {
    id: "DEPENDENT",
    severity: "WARNING",
    requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    supersededBy: ["OWNER"],
    evaluate: () => ({ title: "dependent", detail: "d", parts: [] }),
  };

  /** Registers rules in ALL_RULES for one assertion, then restores it. */
  function withRegistered(rules: Rule[], assertion: () => void): void {
    const restore = [...ALL_RULES];
    ALL_RULES.push(...rules);
    try {
      assertion();
    } finally {
      ALL_RULES.length = 0;
      ALL_RULES.push(...restore);
    }
  }

  it("drops the dependent finding when its owner fires", () => {
    const ids = evaluate(aBuild(), [owner, dependent]).map((f) => f.ruleId);
    expect(ids).toEqual(["OWNER"]);
  });

  it("keeps the dependent finding when its owner stays silent", () => {
    const ids = evaluate(aBuild(), [ownerSilent, dependent]).map((f) => f.ruleId);
    expect(ids).toEqual(["DEPENDENT"]);
  });

  it("suppresses correctly even when the owner is not in the passed subset", () => {
    // The critical case. The runner must pull OWNER from ALL_RULES to decide,
    // and must NOT emit it. This is the exact call shape every rule test uses,
    // which is why in-predicate self-suppression hid the bug.
    withRegistered([owner], () => {
      expect(evaluate(aBuild(), [dependent])).toEqual([]);
    });
  });

  it("never emits a rule that was evaluated only for suppression", () => {
    withRegistered([owner], () => {
      expect(evaluate(aBuild(), [dependent]).map((f) => f.ruleId)).not.toContain("OWNER");
    });
  });

  it("keeps the dependent finding when the unrequested owner does not fire", () => {
    withRegistered([ownerSilent], () => {
      expect(evaluate(aBuild(), [dependent]).map((f) => f.ruleId)).toEqual(["DEPENDENT"]);
    });
  });
});

// A3 — completeness checks must not shout at a half-built machine.
describe("phase", () => {
  const completeness: Rule = {
    id: "COMPLETENESS",
    severity: "BLOCKER",
    requires: ["cpu"],
    reads: [{ category: "cpu", field: "socket" }],
    phase: "on_complete",
    evaluate: () => ({ title: "t", detail: "d", parts: [] }),
  };

  it("stays silent on a partial build", () => {
    expect(evaluate({ cpu: aBuild().cpu, memory: [], storage: [] }, [completeness])).toEqual([]);
  });

  it("fires once every category is filled", () => {
    expect(evaluate(aBuild(), [completeness])).toHaveLength(1);
  });

  it("fires on a complete build with no graphics card", () => {
    // COMPLETE_BUILD_CATEGORIES excludes gpu on purpose. If it did not, a
    // GPU-less build would never count as complete and GRAPHICS_PRESENT — the
    // rule that exists to check exactly that — could never fire.
    expect(evaluate(aBuild({ gpu: undefined }), [completeness])).toHaveLength(1);
  });
});

// A4 — rule tests must call evaluateRule, never evaluate(build, [rule]).
describe("evaluateRule", () => {
  it("evaluates a single rule", () => {
    expect(evaluateRule(aBuild(), alwaysFails("SOLO", "INFO")).map((f) => f.ruleId)).toEqual([
      "SOLO",
    ]);
  });

  it("still applies suppression from rules outside the subset", () => {
    const owner: Rule = {
      id: "SOLO_OWNER",
      severity: "BLOCKER",
      requires: ["cpu"],
      reads: [{ category: "cpu", field: "socket" }],
      evaluate: () => ({ title: "o", detail: "d", parts: [] }),
    };
    const dependent: Rule = {
      ...alwaysFails("SOLO_DEPENDENT", "WARNING"),
      supersededBy: ["SOLO_OWNER"],
    };
    const restore = [...ALL_RULES];
    ALL_RULES.push(owner);
    try {
      expect(evaluateRule(aBuild(), dependent)).toEqual([]);
    } finally {
      ALL_RULES.length = 0;
      ALL_RULES.push(...restore);
    }
  });
});
