// The compatibility rules engine. This package must never gain a runtime
// dependency — it ships to the browser and runs on every build mutation, under
// a 15KB gzipped budget. Enforced by no-deps.test.ts and purity.test.ts.
//
export * from "./build";
export * from "./layout";
export * from "./power";
export * from "./rules/index";
export * from "./runner";
export * from "./types";

// Test fixtures, the golden corpus and the reads recorder are published from
// "@anvil/engine/testing" instead of here. They are dev-only and cost ~1.9KB
// gzipped — 13% of the browser budget — for something no runtime consumer
// references.
