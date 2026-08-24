/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import { defineConfig } from "vitest/config";

// Deliberately does not load the React plugin: the suites cover the simulator,
// which is plain TypeScript with no JSX.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
