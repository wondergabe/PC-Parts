import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `@anvil/ui` ships TypeScript source rather than a build artefact, so Next
  // has to compile it the same way it compiles this app's own files.
  transpilePackages: ["@anvil/ui"],
};

export default nextConfig;
