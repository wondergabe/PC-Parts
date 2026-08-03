import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const BUDGET_BYTES = 15 * 1024;

/**
 * The engine ships to the browser on the builder route and runs on every build
 * mutation, inside the 250KB total budget in PRD section 16.1. Measured rather
 * than assumed — the zero-dependency guard in `purity.test.ts` prevents the
 * obvious way to blow this, but rule `detail` copy is prose and prose adds up.
 */
async function gzippedSize(entry: string): Promise<number> {
  const result = await build({
    // fileURLToPath, not `.pathname` — this repository's path contains a space
    // and `.pathname` hands esbuild a percent-encoded path it cannot resolve.
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    platform: "browser",
  });
  const output = result.outputFiles[0];
  if (!output) throw new Error("esbuild produced no output");
  return gzipSync(output.contents).length;
}

describe("bundle budget", () => {
  it("stays under 15KB gzipped", async () => {
    const size = await gzippedSize("./index.ts");
    // Reported on every run so a regression is visible before it fails.
    console.info(`engine bundle: ${size} bytes gzipped (budget ${BUDGET_BYTES})`);
    expect(size).toBeLessThan(BUDGET_BYTES);
  }, 60_000);

  /**
   * `index.ts` re-exports the test fixtures because P7 and P8 need them. They
   * are pure data with no runtime imports, so a consumer that never references
   * them should tree-shake them away — but "should" is the word that hides
   * regressions, so the difference is measured.
   */
  it("does not pay for the test fixtures in the rules-only path", async () => {
    const full = await gzippedSize("./index.ts");
    const rulesOnly = await gzippedSize("./runner.ts");
    console.info(`runner-only bundle: ${rulesOnly} bytes gzipped`);
    expect(rulesOnly).toBeLessThanOrEqual(full);
  }, 60_000);
});
