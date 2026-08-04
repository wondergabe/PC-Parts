import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

/**
 * The permanent half of P5 Task 1's harness verification.
 *
 * The probes that proved `pnpm typecheck` and `pnpm test` were blind to `.tsx`
 * were deleted once they had been watched failing. This one stays, because
 * nothing else would notice if a later config edit re-narrowed the globs or
 * dropped the jsdom environment — the suite would simply go quiet, report
 * green, and every component test in `packages/ui` would stop running without
 * a single failure to show for it.
 *
 * It asserts three things at once, deliberately: that a `.test.tsx` file is
 * collected at all, that JSX compiles, and that a DOM exists to render into.
 */
function Probe(): React.ReactElement {
  return <p>tsx collection works</p>;
}

it("collects .test.tsx, compiles JSX, and renders into a DOM", () => {
  render(<Probe />);
  expect(screen.getByText("tsx collection works")).toBeDefined();
  expect(document.querySelector("p")?.textContent).toBe("tsx collection works");
});
