import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Apply the same migrations as production to the test D1
const migrations = await readD1Migrations("./migrations");

export default defineConfig({
  define: { IS_LOCAL: "false" },
  plugins: [
    cloudflareTest({
      config: true,
      miniflare: {
        bindings: { TEST_MIGRATIONS: migrations },
        // cloudflare.config.ts cannot hold the directory. Keep it the same as publicDir in vite.config.ts
        assets: { directory: "./dist" },
      },
    }),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
