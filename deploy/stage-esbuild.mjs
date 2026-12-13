// Resolve the target package from the native builder's multi-CPU installation.
// The runtime stage verifies its version and runs it on the target platform.
import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";

const fromEsbuild = createRequire(import.meta.resolve("esbuild"));
const arch = process.env.TARGETARCH === "amd64" ? "x64" : process.env.TARGETARCH;
const name = `@esbuild/linux-${arch}`;
const source = dirname(fromEsbuild.resolve(`${name}/package.json`));
cpSync(source, `/native/${name}`, { recursive: true });
