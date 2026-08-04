/**
 * @vitest-environment node
 */
import { expect, it } from "vitest";

/**
 * P5 Task 1 Step 7's assertion, and it lives here rather than in `packages/ui`
 * on purpose: a package cannot prove its own entry point resolves by importing
 * itself through a relative path.
 *
 * Every test inside `packages/ui` imports from `./something`. All of them would
 * keep passing if the `exports` map were wrong, missing, or pointed at a file
 * that does not exist — and P6 and P7 would be unable to import a single
 * symbol. This is the only place that difference is visible.
 */
it("resolves @anvil/ui by package name, not by path", async () => {
  const mod = await import("@anvil/ui");
  expect(mod).toBeDefined();
});
