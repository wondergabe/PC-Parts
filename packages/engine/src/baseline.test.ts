import { describe, expect, it } from "vitest";
import { evaluate } from "./runner";
import { aBuild } from "./testing/fixtures";

/**
 * `aBuild()` must produce zero findings.
 *
 * Every rule test in Tasks 5–11 works by breaking exactly one thing, so if the
 * baseline is not clean those failures mean nothing — a test could pass because
 * of the fault it introduced or because of one already sitting in the fixture.
 *
 * Keep this green through every subsequent task. The moment a new rule fires on
 * the default build, either the rule or the fixture is wrong, and this catches
 * it immediately rather than at Task 12 when the golden corpus goes red for
 * reasons nobody can attribute.
 */
describe("fixture baseline", () => {
  it("produces no findings for the default build", () => {
    expect(evaluate(aBuild())).toEqual([]);
  });
});
