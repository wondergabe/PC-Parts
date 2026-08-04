import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // `.tsx` matters as much as `.ts`: every component test P5 writes is a
    // `.test.tsx`, and while this glob said `.test.ts` a file asserting
    // `expect(1).toBe(2)` sat in the tree and the suite reported 540 passed.
    include: ["packages/**/src/**/*.test.{ts,tsx}", "apps/**/src/**/*.test.{ts,tsx}"],
  },
});
