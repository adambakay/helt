import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    // The native app in mobile/ has its own dependencies and test run
    exclude: [...configDefaults.exclude, "mobile/**"],
  },
});
