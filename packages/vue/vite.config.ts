import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// Build de librería: un solo módulo ESM. Vue y los paquetes
// @strokeload/* quedan externos (los resuelve el bundler del
// consumidor, igual que en el adaptador React).
export default defineConfig({
  plugins: [
    vue(),
    {
      // El import de la hoja compartida (@strokeload/core/styles.css)
      // se conserva TAL CUAL en el JS emitido, como hace tsc en el
      // adaptador React: nada de extraerla a un style.css propio —
      // la fuente única es la hoja del núcleo y la resuelve el
      // bundler del consumidor vía los exports de @strokeload/core.
      name: "strokeload-externalize-core-css",
      enforce: "pre",
      resolveId(id) {
        if (id === "@strokeload/core/styles.css") {
          return { id, external: true };
        }
        return null;
      },
    },
  ],
  build: {
    lib: {
      entry: fileURLToPath(new URL("./src/index.ts", import.meta.url)),
      formats: ["es"],
      fileName: () => "index.js",
    },
    rollupOptions: {
      external: ["vue", "@strokeload/core", "@strokeload/core-schema"],
    },
    emptyOutDir: false,
  },
});
