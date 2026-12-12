import { defineConfig } from "vitest/config";

// Pruebas de las reglas de seguridad: necesitan el simulador de Firebase (npm run test:rules)
export default defineConfig({
  test: { include: ["tests/rules/**/*.test.js"], testTimeout: 20000, hookTimeout: 60000, fileParallelism: false },
});
