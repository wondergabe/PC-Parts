import { describe, expect, it } from "vitest";
import { SCHEMA_PACKAGE_VERSION } from "./index";

describe("workspace", () => {
  it("resolves the schema package", () => {
    expect(SCHEMA_PACKAGE_VERSION).toBe("0.0.0");
  });
});
