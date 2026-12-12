import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["tests/**/*.test.js"], exclude: ["tests/rules/**", "node_modules/**"] },
});
