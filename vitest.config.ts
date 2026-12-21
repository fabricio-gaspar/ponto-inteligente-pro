import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    // Unit tests can run without real Supabase credentials.
    env: {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || "https://example.invalid",
      VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "ci-test-public-key",
    },
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx,js}"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src"), "npm:zod@4.6.6": "zod" },
  },
});
