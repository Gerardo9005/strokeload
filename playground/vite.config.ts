import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// En GitHub Pages el sitio vive bajo /strokeload/; el workflow de Pages
// define PAGES_BASE=/strokeload/. En local se queda en "/".
export default defineConfig({
  plugins: [react()],
  base: process.env.PAGES_BASE ?? "/",
});
