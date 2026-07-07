import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  build: {
    outDir: path.resolve(__dirname, "plugin-dist"),
    emptyOutDir: false,
    lib: {
      entry: path.resolve(__dirname, "src/plugin/code.ts"),
      formats: ["cjs"],
      fileName: () => "code.js",
    },
    rollupOptions: {
      external: [],
    },
  },
});
