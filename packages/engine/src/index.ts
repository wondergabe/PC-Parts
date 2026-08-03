// The compatibility rules engine. This package must never gain a runtime
// dependency — it ships to the browser and runs on every build mutation, under
// a 15KB gzipped budget. Enforced by no-deps.test.ts and purity.test.ts.
//
// The layout solver is added by Task 10.
export * from "./build";
export * from "./power";
export * from "./rules/index";
export * from "./runner";
export * from "./types";

// Exported deliberately: P7's builder tests and P8's solver tests both need
// realistic build objects, and one shared factory set is what stops three
// subtly different notions of "a valid build" appearing across three plans.
// They are pure data factories with no runtime imports, and consumers that do
// not import them tree-shake them away — Task 12 measures whether that holds.
export * from "./testing/fixtures";
