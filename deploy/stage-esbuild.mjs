// Run in the API workspace on the target platform. Resolve through esbuild
// itself so the selected binary comes from pnpm's integrity-checked lockfile.
import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";

const fromEsbuild = createRequire(import.meta.resolve("esbuild"));
const name = `@esbuild/${process.platform}-${process.arch}`;
const source = dirname(fromEsbuild.resolve(`${name}/package.json`));
cpSync(source, `/native/${name}`, { recursive: true });
