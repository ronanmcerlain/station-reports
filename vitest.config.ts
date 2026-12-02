import { defineConfig } from "vitest/config";

// Next.js compiles JSX itself; tests need the automatic React runtime.
export default defineConfig({ esbuild: { jsx: "automatic" } });
