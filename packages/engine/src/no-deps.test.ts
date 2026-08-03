import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("@anvil/engine", () => {
  it("has zero runtime dependencies", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      dependencies?: Record<string, string>;
    };

    // This looks like housekeeping and is not. The engine ships to the browser
    // on the builder route under a 15KB gzipped budget, and one innocuous
    // import six months from now is exactly how that budget gets blown.
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });
});
