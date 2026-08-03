import { describe, expect, it } from "vitest";
import { toSnakeCase } from "./naming.js";

describe("toSnakeCase", () => {
  it("converts camelCase", () => {
    expect(toSnakeCase("maxGpuLength")).toBe("max_gpu_length");
  });

  it("leaves single words unchanged", () => {
    expect(toSnakeCase("socket")).toBe("socket");
  });

  it("handles trailing acronyms", () => {
    expect(toSnakeCase("tdpW")).toBe("tdp_w");
    expect(toSnakeCase("pptW")).toBe("ppt_w");
  });

  it("separates trailing digits, which are a qualifier", () => {
    expect(toSnakeCase("bays25")).toBe("bays_25");
    expect(toSnakeCase("bays35")).toBe("bays_35");
  });

  it("keeps embedded digits attached, because they are part of the token", () => {
    // M.2 is the name of the connector, not "m" followed by "2".
    expect(toSnakeCase("m2Slots")).toBe("m2_slots");
    expect(toSnakeCase("usb3Headers")).toBe("usb3_headers");
  });

  it("handles the real field names the categories use", () => {
    expect(toSnakeCase("maxGpuLengthWithFrontFanMm")).toBe("max_gpu_length_with_front_fan_mm");
    expect(toSnakeCase("cagesBlockFrontRadiator")).toBe("cages_block_front_radiator");
    expect(toSnakeCase("epsConnectorsRequired")).toBe("eps_connectors_required");
    expect(toSnakeCase("sidePanelClearanceMm")).toBe("side_panel_clearance_mm");
  });

  it("is idempotent on already-snake input", () => {
    expect(toSnakeCase("max_gpu_length")).toBe("max_gpu_length");
  });
});
