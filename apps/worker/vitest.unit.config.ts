import { defineConfig } from "vitest/config";

/**
 * Unit tests of the Worker's pure modules (no Workers runtime, no D1): plain Node, so they also
 * run where workerd cannot start. Everything else runs in workerd via `vitest.config.ts`.
 */
export default defineConfig({
  test: {
    include: ["test/unit/**/*.test.ts"],
    environment: "node",
  },
});
