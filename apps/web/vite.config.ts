import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/socket.io": { target: "http://127.0.0.1:3000", ws: true },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    maxWorkers: 1,
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary"],
      include: ["src/**/*.{ts,tsx}"],
      // Tests, MSW mock handlers and the bootstrap file are not product code.
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/mocks/**",
        "src/test-setup.ts",
        "src/main.tsx",
        "src/**/*.d.ts",
      ],
    },
  },
});
