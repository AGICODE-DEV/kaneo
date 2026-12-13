import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import test from "node:test";

test("the root Docker context keeps public placeholders and excludes local settings", () => {
  const tmp = mkdtempSync(join(tmpdir(), "kaneo-context-"));
  const context = join(tmp, "context");
  const output = join(tmp, "output");
  try {
    mkdirSync(context);
    copyFileSync(
      new URL("../../.dockerignore", import.meta.url),
      join(context, ".dockerignore"),
    );
    writeFileSync(join(context, "Dockerfile"), "FROM scratch\nCOPY . /\n");
    const keep = ["apps/web/.env.production", "pnpm-lock.yaml"];
    for (const file of [
      ...keep,
      ".env.local",
      "apps/api/.env",
      "apps/web/.env.local",
      "apps/web/.env.production.local",
      "packages/email/.env",
      "packages/permissions/.npmrc",
    ]) {
      const path = join(context, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, "fixture");
    }
    execFileSync(
      "docker",
      [
        "buildx",
        "build",
        "--network=none",
        "--output",
        "type=local,dest=output",
        "context",
      ],
      { cwd: tmp, timeout: 120_000, stdio: "pipe" },
    );
    const files = readdirSync(output, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        relative(output, join(entry.parentPath, entry.name)).replaceAll("\\", "/"),
      )
      .filter((path) => !["Dockerfile", ".dockerignore"].includes(path));
    assert.deepEqual(files.sort(), keep);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
