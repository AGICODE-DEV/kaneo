import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "../..");

test("Linux image scripts stay LF even with core.autocrlf enabled", () => {
  const scripts = [
    "deploy/kaneo-entrypoint.sh",
    "apps/web/runtime-storage.sh",
    "apps/web/env.sh",
    "apps/web/env.awk",
  ];
  const attributes = execFileSync(
    "git",
    ["check-attr", "eol", "--", ...scripts],
    { cwd: root, encoding: "utf8" },
  ).split(/\r?\n/);
  for (const script of scripts) {
    assert.ok(attributes.includes(`${script}: eol: lf`), script);
    assert.ok(!readFileSync(resolve(root, script)).includes(13), script);
  }
});
