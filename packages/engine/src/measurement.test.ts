import { describe, expect, it } from "vitest";
import { LOAD_ESTIMATE_READS, TRANSIENT_ESTIMATE_READS, estimateTransientPeakW } from "./power";
import { CLEARANCE_RULES } from "./rules/clearance";
import { evaluateRule } from "./runner";
import { aBuild, aCase, aCooler, aGpu } from "./testing/fixtures";
import type { Rule } from "./types";

function byId(id: string): Rule {
  const rule = CLEARANCE_RULES.find((r) => r.id === id);
  if (!rule) throw new Error(`no rule ${id}`);
  return rule;
}

/**
 * P5's `ClearanceDiagram` claims it "cannot disagree with the verdict" because
 * it renders the same numbers the rule compared. That is only true if the rule
 * hands them over structurally. Parsing them back out of `detail` prose would
 * make the claim false the first time a message is reworded.
 */
describe("clearance findings carry structured measurements", () => {
  it("reports the cooler height, the case limit and the overrun", () => {
    const build = aBuild({
      cooler: aCooler({ heightMm: 175 }),
      case: aCase({ maxCoolerHeightMm: 170 }),
    });
    const [finding] = evaluateRule(build, byId("CLEARANCE_COOLER_HEIGHT"));

    expect(finding?.measurement).toEqual({
      kind: "clearance",
      actualMm: 175,
      limitMm: 170,
      overrunMm: 5,
      actualLabel: "Cooler height",
      limitLabel: "Case clearance",
    });
  });

  it("reports the GPU length against the case limit", () => {
    const build = aBuild({
      gpu: aGpu({ lengthMm: 380 }),
      case: aCase({ maxGpuLengthMm: 360 }),
    });
    const [finding] = evaluateRule(build, byId("CLEARANCE_GPU_LENGTH"));

    expect(finding?.measurement).toEqual({
      kind: "clearance",
      actualMm: 380,
      limitMm: 360,
      overrunMm: 20,
      actualLabel: "Card length",
      limitLabel: "Case clearance",
    });
  });

  it("carries the same numbers the message states", () => {
    const build = aBuild({
      cooler: aCooler({ heightMm: 175 }),
      case: aCase({ maxCoolerHeightMm: 170 }),
    });
    const [finding] = evaluateRule(build, byId("CLEARANCE_COOLER_HEIGHT"));
    const m = finding?.measurement;
    if (m?.kind !== "clearance") throw new Error("expected a clearance measurement");

    // The diagram and the prose must not be able to drift apart.
    expect(finding?.detail).toContain(`${m.actualMm}mm`);
    expect(finding?.detail).toContain(`${m.limitMm}mm`);
    expect(finding?.detail).toContain(`${m.overrunMm}mm`);
  });

  it("is absent when the rule does not fire", () => {
    const build = aBuild({
      cooler: aCooler({ heightMm: 170 }),
      case: aCase({ maxCoolerHeightMm: 170 }),
    });
    expect(evaluateRule(build, byId("CLEARANCE_COOLER_HEIGHT"))).toHaveLength(0);
  });
});

describe("estimateTransientPeakW", () => {
  it("returns the card's momentary peak, rounded to a watt", () => {
    const build = aBuild({ gpu: aGpu({ tbpW: 320, transientMultiplier: 1.9 }) });
    expect(estimateTransientPeakW(build)).toBe(608);
  });

  it("returns null without a graphics card, rather than a misleading zero", () => {
    expect(estimateTransientPeakW(aBuild({ gpu: undefined }))).toBeNull();
  });

  /**
   * The reason this is a separate function rather than a field on
   * `PowerEstimate`. `LOAD_ESTIMATE_READS` is spread into PSU_WATTAGE_MIN,
   * which is a BLOCKER. Adding `transientMultiplier` to it would gate that
   * BLOCKER on a field manufacturers do not publish, so it would sit below
   * VERIFIED and downgrade the engine's headline power check to a WARNING on
   * essentially every build — silently, which is the worst failure mode the
   * confidence model exists to prevent (AGENTS.md section 4).
   */
  it("keeps transientMultiplier out of the load-estimate read set", () => {
    const leaked = LOAD_ESTIMATE_READS.filter((r) => r.field === "transientMultiplier");
    expect(leaked).toEqual([]);
  });

  it("declares the fields it reads", () => {
    expect(TRANSIENT_ESTIMATE_READS).toEqual([
      { category: "gpu", field: "tbpW" },
      { category: "gpu", field: "transientMultiplier" },
    ]);
  });
});
