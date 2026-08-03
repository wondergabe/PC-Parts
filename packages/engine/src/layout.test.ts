import type { PcCase } from "@anvil/schema";
import { describe, expect, it } from "vitest";
import { solveLayout } from "./layout";
import { aBuild, aCase, aCooler, aGpu, aStorage } from "./testing/fixtures";

// Fixture case: top mount 240/280/360 @55mm, front mount 240/360 @60mm,
// maxGpuLengthMm 360, maxGpuLengthWithFrontFanMm 330, 2x 3.5" bays.
type Mounts = PcCase["radiatorSupport"];

const sata35 = () => aStorage({ interface: "SATA III", formFactor: '3.5"' });
const aio = (size: number) =>
  aCooler({
    type: "aio",
    radiatorSizeMm: size,
    radiatorThicknessMm: 27,
    fanThicknessMm: 25,
    heightMm: 0,
  });

/** `radiatorSupport` is a relation array, not an object keyed by position. */
const frontOnlyMounts: Mounts = [{ position: "front", sizes: ["360"], maxThicknessMm: 60 }];

describe("solveLayout", () => {
  it("prefers a top mount, leaving the front clear for a long card", () => {
    const result = solveLayout(aBuild({ cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.radiatorMount).toBe("top");
    expect(result.assignment.frontFansUsable).toBe(true);
    expect(result.assignment.gpuLengthLimitMm).toBe(360);
  });

  it("falls back to the front mount and tightens the GPU limit accordingly", () => {
    const narrowTop = aCase({
      radiatorSupport: [
        { position: "top", sizes: ["240"], maxThicknessMm: 55 },
        { position: "front", sizes: ["240", "360"], maxThicknessMm: 60 },
      ],
    });
    const result = solveLayout(
      aBuild({ case: narrowTop, cooler: aio(360), gpu: aGpu({ lengthMm: 320 }) }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.radiatorMount).toBe("front");
    expect(result.assignment.gpuLengthLimitMm).toBe(330);
    expect(result.assignment.frontFansUsable).toBe(false);
  });

  // THE case this task exists for. Every individual rule passes.
  it("reports infeasible when the only radiator mount steals the GPU's space", () => {
    const frontOnly = aCase({ radiatorSupport: frontOnlyMounts });
    const build = aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) });

    const result = solveLayout(build);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.kind).toBe("gpu_vs_radiator");
    expect(result.conflicts[0]?.detail).toContain("350");
    expect(result.conflicts[0]?.detail).toContain("330");
  });

  it("removes drive cages to make room, and says so", () => {
    const frontOnly = aCase({
      radiatorSupport: frontOnlyMounts,
      cagesBlockFrontRadiator: true,
    });
    const result = solveLayout(
      aBuild({ case: frontOnly, cooler: aio(360), gpu: aGpu({ lengthMm: 300 }), storage: [] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assignment.drivesInCages).toBe(0);
  });

  it("reports infeasible when removing the cages loses bays the build needs", () => {
    const frontOnly = aCase({
      radiatorSupport: frontOnlyMounts,
      cagesBlockFrontRadiator: true,
    });
    const build = aBuild({
      case: frontOnly,
      cooler: aio(360),
      gpu: aGpu({ lengthMm: 300 }),
      storage: [sata35(), sata35()],
    });
    const result = solveLayout(build);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts.some((c) => c.kind === "drives_vs_radiator")).toBe(true);
  });

  it("reports no_mount when the radiator is too thick for any mount that takes its size", () => {
    const build = aBuild({
      cooler: aCooler({
        type: "aio",
        radiatorSizeMm: 360,
        radiatorThicknessMm: 60,
        fanThicknessMm: 25,
        heightMm: 0,
      }),
    });
    const result = solveLayout(build);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.kind).toBe("no_mount");
  });

  it("is feasible with an air cooler and no radiator at all", () => {
    expect(solveLayout(aBuild()).ok).toBe(true);
  });

  it("is feasible for a partial build with no case yet", () => {
    expect(solveLayout({ memory: [], storage: [] }).ok).toBe(true);
  });

  it("is deterministic", () => {
    const build = aBuild({ cooler: aio(360) });
    expect(solveLayout(build)).toEqual(solveLayout(build));
  });

  // Each failed candidate records why, so the user sees what every option cost
  // rather than a bare "doesn't fit".
  it("reports one conflict per rejected mount", () => {
    const bothMountsTooTight = aCase({
      radiatorSupport: [
        { position: "top", sizes: ["360"], maxThicknessMm: 60 },
        { position: "front", sizes: ["360"], maxThicknessMm: 60 },
      ],
      maxGpuLengthMm: 300,
      maxGpuLengthWithFrontFanMm: 280,
    });
    const result = solveLayout(
      aBuild({ case: bothMountsTooTight, cooler: aio(360), gpu: aGpu({ lengthMm: 350 }) }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts.every((c) => c.kind === "gpu_vs_radiator")).toBe(true);
  });
});
