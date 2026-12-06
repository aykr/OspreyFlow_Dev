import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // `compute-tier1/` is ComputePort Tier 1's Node script (ADR-028), moved here from the React workspace in 0.7.5 slice D3.
    include: ["test/**/*.test.ts", "compute-tier1/**/*.test.mjs"],
    exclude: ["**/node_modules/**", "dist/**"],
    // One test file at a time on macOS. Each `supertest` request opens a server and a connection of its own; macOS has
    // 16,384 local ports and holds a closed one for 30 seconds, so the whole suite run in parallel uses them all and fails
    // with `EADDRNOTAVAIL`. Linux does not run out, and keeps vitest's own default.
    ...(process.platform === "darwin" ? { maxWorkers: 1 } : {}),
    // CI only: the shared runner machine is slower than a builder's, and run 2 of the self-hosted trial timed tests out at vitest's
    // default 5,000 ms (graph-timeline.test.ts:81 and others). Locally, with CI unset, the default stays 5,000 ms.
    testTimeout: process.env["CI"] ? 20_000 : 5_000,
  },
});
