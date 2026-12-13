// Bind-mounted into apps/api at build time so imports use the API's dependencies.
import assert from "node:assert/strict";
import { accessSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { registerTools } from "@kaneo/mcp/tools";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

for (const name of [
  "bcryptjs",
  "hono",
  "pg",
  "drizzle-orm",
  "better-auth",
  "ioredis",
  "valibot",
  "octokit",
  "@modelcontextprotocol/sdk",
]) {
  accessSync(new URL(`node_modules/${name}/package.json`, import.meta.url));
}

for (const name of ["email", "permissions", "importers"]) {
  const pkg = new URL(`node_modules/@kaneo/${name}/`, import.meta.url);
  accessSync(new URL("dist/index.js", pkg));
  assert.equal(existsSync(new URL("src", pkg)), false);
}
assert.equal(typeof registerTools, "function");
assert.equal(typeof nodeProfilingIntegration, "function");

// react-email ships esbuild even on production installs. Exercise its native
// executable on the target platform instead of relying on a package.json check.
const email = createRequire(import.meta.resolve("@kaneo/email"));
const renderer = createRequire(email.resolve("react-email"));
renderer("esbuild").transformSync("const ok = true");
