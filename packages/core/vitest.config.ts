import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // El núcleo es agnóstico de framework Y de DOM: sus tests corren en
    // Node puro, sin jsdom. Lo que necesita DOM entra por adaptador
    // inyectado (ver src/sanitizeSvg.ts) o por interfaces estructurales
    // (ver src/liquidGeometry.ts), y los tests usan dobles propios.
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
