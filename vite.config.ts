import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
    build: {
        rollupOptions: {
            input: {
                arena: fileURLToPath(new URL("./index.html", import.meta.url)),
                strategy: fileURLToPath(new URL("./strategy.html", import.meta.url)),
                interleavings: fileURLToPath(new URL("./interleavings.html", import.meta.url)),
                evaluation: fileURLToPath(new URL("./eval.html", import.meta.url)),
            },
        },
    },
});