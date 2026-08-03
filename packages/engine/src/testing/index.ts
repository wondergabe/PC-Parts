/**
 * Test-support surface, published separately from the engine's main entry.
 *
 * These are exported for P7's builder tests and P8's solver tests — one shared
 * factory set is what stops three subtly different notions of "a valid build"
 * appearing across three plans. They are not shipped to the browser: keeping
 * them out of `src/index.ts` is worth ~1.9KB of a 15KB gzipped budget, which is
 * 13% of the whole allowance for something no runtime consumer references.
 *
 * Import as `@anvil/engine/testing`.
 */
export * from "./corpus";
export * from "./fixtures";
export * from "./reads";
