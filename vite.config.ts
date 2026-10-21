import { defineConfig } from "vite";
import { env } from "node:process";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Fail closed in a PR preview until it has its own test-only Supabase database.
// The production project ref is public configuration, not a secret.
const unsafeQuoteDeskPreview = env.CONTEXT === "deploy-preview"
  && (!env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL.includes("pijkrcctijgzyatysltt"));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_TQG_PREVIEW_UNSAFE": JSON.stringify(unsafeQuoteDeskPreview ? "true" : "false"),
  },
  server: {
    port: 5173,
  },
});
