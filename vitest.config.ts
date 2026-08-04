import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // `.tsx` matters as much as `.ts`: every component test P5 writes is a
    // `.test.tsx`, and while this glob said `.test.ts` a file asserting
    // `expect(1).toBe(2)` sat in the tree and the suite reported 540 passed.
    include: ["packages/**/src/**/*.test.{ts,tsx}", "apps/**/src/**/*.test.{ts,tsx}"],
    // Only the UI packages get a DOM. `packages/engine` is required to be pure
    // and is asserted to have no I/O and no ambient state — handing it a
    // `window` would remove the environmental reason those guarantees hold,
    // and jsdom costs real startup time on a suite the builder runs constantly.
    environmentMatchGlobs: [
      ["packages/ui/**", "jsdom"],
      ["apps/web/**", "jsdom"],
    ],
  },
});
