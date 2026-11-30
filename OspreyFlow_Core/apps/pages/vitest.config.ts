import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    exclude: ["**/node_modules/**", "dist/**"],
    // One test file at a time on macOS. Each `supertest` request opens a server and a connection of its own; macOS has
    // 16,384 local ports and holds a closed one for 30 seconds, so the whole suite run in parallel uses them all and fails
    // with `EADDRNOTAVAIL`. Linux does not run out, and keeps vitest's own default.
    ...(process.platform === "darwin" ? { maxWorkers: 1 } : {}),
  },
});
