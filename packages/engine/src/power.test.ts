import { describe, expect, it } from "vitest";
import { estimateLoad, fanCount } from "./power";
import {
  aBuild,
  aCase,
  aCooler,
  aCpu,
  aGpu,
  aMemory,
  aMotherboard,
  aStorage,
} from "./testing/fixtures";

describe("estimateLoad", () => {
  it("sums the PRD section 10.3 model for the default build", () => {
    // cpu 88 + gpu 320 + memory 2×3 + nvme 1×8 + sata 0 + fans 5×2
    // + pump 0 (air cooler) + motherboard 40 (B850) + overhead 15 = 487
    const estimate = estimateLoad(aBuild());
    expect(estimate.loadW).toBe(487);
  });

  it("reports a breakdown that sums to the total", () => {
    const { loadW, breakdown } = estimateLoad(aBuild());
    const sum = Object.values(breakdown).reduce((a, b) => a + b, 0);
    expect(sum).toBe(loadW);
  });

  it("uses CPU package power, not TDP", () => {
    const withHigherPpt = estimateLoad(aBuild({ cpu: aCpu({ tdpW: 65, pptW: 200 }) }));
    expect(withHigherPpt.breakdown.cpu).toBe(200);
  });

  it("adds pump draw for an AIO cooler", () => {
    const aio = aCooler({ type: "aio", radiatorSizeMm: 360, heightMm: 0, fanCount: 3 });
    expect(estimateLoad(aBuild({ cooler: aio })).breakdown.pump).toBe(10);
  });

  it("charges no pump draw for an air cooler", () => {
    expect(estimateLoad(aBuild()).breakdown.pump).toBe(0);
  });

  // The plan asserted only the middle tier here, which passes even if both
  // tier lists are deleted. All three are pinned.
  it("scales motherboard base draw by chipset tier", () => {
    const draw = (chipset: string) =>
      estimateLoad(aBuild({ motherboard: aMotherboard({ chipset }) })).breakdown.motherboard;

    expect(draw("X870E")).toBe(50);
    expect(draw("B850")).toBe(40);
    expect(draw("A620")).toBe(30);
  });

  it("handles a partial build without a GPU or CPU", () => {
    const estimate = estimateLoad({ memory: [], storage: [] });
    expect(estimate.loadW).toBeGreaterThan(0);
    expect(estimate.breakdown.cpu).toBe(0);
    expect(estimate.breakdown.gpu).toBe(0);
  });

  it("recommends 1.4x load, rounded up to a standard wattage", () => {
    // 487 × 1.4 = 681.8 → next standard above the GPU's own 750 floor is 750
    expect(estimateLoad(aBuild()).recommendedPsuW).toBe(750);
  });

  it("respects the GPU's own recommendation as a floor", () => {
    const thirsty = aGpu({ tbpW: 100, recommendedPsuW: 1000 });
    expect(estimateLoad(aBuild({ gpu: thirsty })).recommendedPsuW).toBe(1000);
  });

  it("never caps a recommendation below what the build needs (A14)", () => {
    const extreme = aGpu({ tbpW: 2000, recommendedPsuW: 0 });
    const { loadW, recommendedPsuW } = estimateLoad(aBuild({ gpu: extreme }));
    expect(recommendedPsuW).toBeGreaterThanOrEqual(loadW);
    expect(recommendedPsuW).toBeGreaterThan(1600);
  });

  it("is pure — evaluating twice yields an identical estimate", () => {
    const build = aBuild();
    expect(estimateLoad(build)).toEqual(estimateLoad(build));
  });
});

describe("fanCount", () => {
  it("counts case fans plus cooler fans", () => {
    const build = aBuild({ case: aCase({ includedFans: 3 }), cooler: aCooler({ fanCount: 2 }) });
    expect(fanCount(build)).toBe(5);
  });

  it("is zero on an empty build", () => {
    expect(fanCount({ memory: [], storage: [] })).toBe(0);
  });
});

describe("counting inputs", () => {
  it("counts each memory module, not each kit", () => {
    const build = aBuild({ memory: [aMemory({ moduleCount: 4 })] });
    expect(estimateLoad(build).breakdown.memory).toBe(12);
  });

  it("charges SATA drives 5W and NVMe drives 8W", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(estimateLoad(build).breakdown.storage).toBe(13);
  });
});
