import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const entrypoint = readFileSync(
  path.join(root, "deploy/kaneo-entrypoint.sh"),
  "utf8",
);
const encoder = entrypoint.slice(
  entrypoint.indexOf("urlencode()"),
  entrypoint.indexOf('api_pid=""'),
);
const composeEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  ...(process.platform === "win32"
    ? {
        USERPROFILE: process.env.USERPROFILE,
        SystemRoot: process.env.SystemRoot,
        ProgramFiles: process.env.ProgramFiles,
        ProgramData: process.env.ProgramData,
        TEMP: process.env.TEMP,
      }
    : {}),
};
for (const value of [
  "-password",
  "--require=bad",
  "-p",
  "space &/#%!'",
  "äöü",
]) {
  test(`database credentials preserve ${JSON.stringify(value)}`, () => {
    const result = spawnSync(
      "sh",
      ["-c", `${encoder}\nurlencode "$1"`, "test", value],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(decodeURIComponent(result.stdout), value);
  });
}

test("minimal Compose configuration uses matching DB defaults without a published DB port", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kaneo-compose-test-"));
  try {
    writeFileSync(
      path.join(dir, "compose.yml"),
      readFileSync(path.join(root, "compose.yml")),
    );
    writeFileSync(
      path.join(dir, ".env"),
      "KANEO_CLIENT_URL=http://localhost:5173\nPOSTGRES_PASSWORD=test-password\nAUTH_SECRET=test-secret-at-least-thirty-two-characters\n",
    );
    const result = spawnSync(
      "docker",
      [
        "compose",
        "--env-file",
        path.join(dir, ".env"),
        "-f",
        path.join(dir, "compose.yml"),
        "config",
        "--format",
        "json",
      ],
      {
        encoding: "utf8",
        env: composeEnv,
      },
    );
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.stdout);
    assert.equal(config.services.postgres.environment.POSTGRES_USER, "kaneo");
    assert.equal(config.services.postgres.environment.POSTGRES_DB, "kaneo");
    assert.equal(
      config.services.postgres.environment.POSTGRES_PASSWORD,
      "test-password",
    );
    assert.equal(config.services.postgres.environment.AUTH_SECRET, undefined);
    assert.equal(config.services.postgres.ports, undefined);
    assert.match(config.services.postgres.healthcheck.test[1], /POSTGRES_USER/);
    assert.match(config.services.kaneo.healthcheck.start_period, /^5m(0s)?$/);
    assert.match(
      readFileSync(path.join(root, "Dockerfile.kaneo"), "utf8"),
      /--start-period=5m /,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("local Compose isolates the database, ports and public web settings", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "kaneo-dev-compose-"));
  try {
    const compose = path.join(dir, "compose.local.yml");
    const env = path.join(dir, ".env.local");
    writeFileSync(compose, readFileSync(path.join(root, "compose.local.yml")));
    writeFileSync(
      env,
      "POSTGRES_USER=local_user\nPOSTGRES_DB=local_db\nPOSTGRES_PASSWORD=fixture\nAUTH_SECRET=api-only\n",
    );
    const result = spawnSync(
      "docker",
      ["compose", "--env-file", env, "-f", compose, "config", "--format", "json"],
      { encoding: "utf8", env: composeEnv },
    );
    assert.equal(result.status, 0, result.stderr);
    const { name, services, volumes } = JSON.parse(result.stdout);
    assert.equal(name, "kaneo-dev");
    assert.equal(volumes.postgres_data.name, "kaneo-dev_postgres_data");
    assert.equal(services.postgres.environment.POSTGRES_USER, "local_user");
    assert.equal(services.postgres.environment.POSTGRES_DB, "local_db");
    assert.equal(services.api.environment.AUTH_SECRET, "api-only");
    assert.equal(services.postgres.environment.AUTH_SECRET, undefined);
    assert.equal(services.web.environment.AUTH_SECRET, undefined);
    assert.equal(services.web.environment.POSTGRES_PASSWORD, undefined);
    assert.equal(services.web.depends_on.api.condition, "service_healthy");
    for (const service of Object.values(services)) {
      for (const port of service.ports ?? []) {
        assert.equal(port.host_ip, "127.0.0.1");
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a stalled API has a bounded startup window", () => {
  const wait = entrypoint.slice(
    entrypoint.indexOf("startup_timeout="),
    entrypoint.indexOf('echo "API is ready"'),
  );
  // Keep a live PID without starting the API or accessing a real database.
  const probe = wait.replace(
    /node --enable-source-maps[^\n]*\napi_pid=\$!/,
    () => "api_pid=$$",
  );
  const result = spawnSync("sh", ["-c", `wget() { return 1; }\n${probe}`], {
    encoding: "utf8",
    timeout: 8_000,
    env: { ...process.env, KANEO_STARTUP_TIMEOUT_SECONDS: "1" },
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /startup timed out/);
});
