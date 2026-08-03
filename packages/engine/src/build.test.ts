import { describe, expect, it } from "vitest";
import { bayCounts, confidenceOf, hasRequired, m2DriveCount, sataDeviceCount } from "./build";
import { aBuild, aStorage, unverify } from "./testing/fixtures";

describe("hasRequired", () => {
  it("is true when every category is present", () => {
    expect(hasRequired(aBuild(), ["cpu", "motherboard"])).toBe(true);
  });

  it("is false when a category is missing", () => {
    expect(hasRequired(aBuild({ gpu: undefined }), ["gpu"])).toBe(false);
  });

  it("treats empty list slots as absent", () => {
    expect(hasRequired(aBuild({ memory: [] }), ["memory"])).toBe(false);
  });
});

describe("confidenceOf", () => {
  it("returns the declared confidence", () => {
    const build = aBuild();
    expect(confidenceOf(build, { category: "cpu", field: "socket" })).toBe("VERIFIED");
  });

  it("returns INFERRED when the field has no recorded confidence", () => {
    expect(confidenceOf(aBuild(), { category: "cpu", field: "unknownField" })).toBe("INFERRED");
  });

  it("returns INFERRED when the part is absent", () => {
    expect(confidenceOf(aBuild({ gpu: undefined }), { category: "gpu", field: "lengthMm" })).toBe(
      "INFERRED",
    );
  });

  it("reflects unverify()", () => {
    const build = aBuild();
    build.cpu = unverify(build.cpu as NonNullable<typeof build.cpu>, "socket");
    expect(confidenceOf(build, { category: "cpu", field: "socket" })).toBe("EXTRACTED");
  });

  // A1 — the regression that matters. Reading only the first list item let a
  // BLOCKER fire on unverified data whenever the unverified part wasn't first.
  it("returns the LOWEST confidence across every part in a list slot", () => {
    const verified = aStorage();
    const unverified = unverify(aStorage(), "formFactor");
    const ref = { category: "storage", field: "formFactor" } as const;

    expect(confidenceOf(aBuild({ storage: [verified, unverified] }), ref)).toBe("EXTRACTED");
    // The order must not matter. Before the fix, this case passed and the one
    // above did not — which is precisely why the bug was invisible.
    expect(confidenceOf(aBuild({ storage: [unverified, verified] }), ref)).toBe("EXTRACTED");
  });

  it("returns VERIFIED only when every part in the slot is verified", () => {
    const ref = { category: "storage", field: "formFactor" } as const;
    expect(confidenceOf(aBuild({ storage: [aStorage(), aStorage()] }), ref)).toBe("VERIFIED");
  });
});

describe("device counting", () => {
  it("counts SATA devices across storage", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(sataDeviceCount(build)).toBe(1);
    expect(m2DriveCount(build)).toBe(1);
  });

  it("counts drive bays by physical size", () => {
    const build = aBuild({
      storage: [
        aStorage({ interface: "SATA III", formFactor: '2.5"' }),
        aStorage({ interface: "SATA III", formFactor: '3.5"' }),
        aStorage({ interface: "PCIe 4.0 x4", formFactor: "2280" }),
      ],
    });
    expect(bayCounts(build)).toEqual({ small: 1, large: 1 });
  });
});
