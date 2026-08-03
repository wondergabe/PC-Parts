import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

/**
 * This looks like housekeeping and is not.
 *
 * The engine ships to the browser on the builder route under a 250KB budget
 * (PRD section 16.1) with 15KB of it allocated here, so one careless runtime
 * import months from now silently blows it — and the failure surfaces as a slow
 * page, not as a test failure, unless something checks.
 *
 * Determinism matters for the same reason it does in P8: identical input must
 * produce identical findings, or the golden corpus in Task 12 becomes flaky and
 * stops being trusted. A flaky corpus is worse than no corpus, because it
 * trains you to re-run rather than investigate.
 */
describe("engine purity", () => {
  const files = sourceFiles(SRC);

  it("finds source files to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("imports external packages as types only", () => {
    const external = /^\s*import\s+(?!type\b)[^;]*?from\s+["'](?![./])([^"']+)["']/gm;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const offenders = [...source.matchAll(external)].map((m) => m[1]);
      expect(offenders, `${file} has runtime imports: ${offenders.join(", ")}`).toEqual([]);
    }
  });

  it("uses no non-deterministic globals", () => {
    const banned = [/\bDate\.now\(/, /\bMath\.random\(/, /\bnew Date\(/];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const pattern of banned) {
        expect(pattern.test(source), `${file} uses ${pattern}`).toBe(false);
      }
    }
  });
});
