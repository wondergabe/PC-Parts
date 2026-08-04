/**
 * @vitest-environment node
 *
 * This guard reads the filesystem and needs no DOM. It must opt out of the
 * package-wide jsdom environment, because under jsdom `import.meta.url` is an
 * http URL rather than a file one, and `fileURLToPath` rejects it with
 * "The URL must be of scheme file".
 */
import { readFileSync, readdirSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

/**
 * Packages that must never be reachable from a browser bundle.
 *
 * `next/*` is here for a different reason than the rest: importing it would
 * work, and that is the problem. It would silently couple `packages/ui` to a
 * framework it is supposed to outlive, so the fonts and the app shell live in
 * `apps/web` and this package sees only CSS variables.
 */
const FORBIDDEN_EXACT = new Set([
  "@anvil/db",
  "drizzle-orm",
  "pg",
  "server-only",
  "next",
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

const FORBIDDEN_PREFIXES = ["next/", "node:", "@anvil/db/", "drizzle-orm/"];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...sourceFiles(path));
      continue;
    }
    // Test files legitimately reach for node:fs — this one does. The shipped
    // surface is what has to stay clean.
    if (/\.test\.tsx?$/.test(entry.name)) continue;
    if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

/** Every module specifier a file imports, however it spells the import. */
function specifiers(source: string): string[] {
  const found: string[] = [];
  const patterns = [
    /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*)["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const spec = match[1];
      if (spec !== undefined) found.push(spec);
    }
  }
  return found;
}

function isForbidden(spec: string): boolean {
  return FORBIDDEN_EXACT.has(spec) || FORBIDDEN_PREFIXES.some((p) => spec.startsWith(p));
}

describe("@anvil/ui ships to the browser", () => {
  it("finds source files to check", () => {
    // Without this the whole suite passes vacuously the day someone moves
    // the source directory, and it would pass most loudly when it is least
    // true — an empty scan is a clean scan.
    expect(sourceFiles(SRC).length).toBeGreaterThan(0);
  });

  it("imports nothing server-only", () => {
    const offences: string[] = [];
    for (const file of sourceFiles(SRC)) {
      for (const spec of specifiers(readFileSync(file, "utf8"))) {
        if (isForbidden(spec)) offences.push(`${file.slice(SRC.length)} imports ${spec}`);
      }
    }
    expect(offences).toEqual([]);
  });

  it("declares no server-only runtime dependency", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    const declared = Object.keys(pkg.dependencies ?? {});
    expect(declared.filter(isForbidden)).toEqual([]);
  });
});
