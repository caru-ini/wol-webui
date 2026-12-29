import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { signIn, startMockIssuer } from "./auth/mock-issuer.ts";

const ROOT = join(import.meta.dir, "../..");
const BINARY = join(ROOT, "dist/wol-webui");

// Nothing of the repository is near: all the binary has is what is inside it.
const dir = mkdtempSync(join(tmpdir(), "wol-binary-"));
const issuer = await startMockIssuer();
let server: Bun.Subprocess<"ignore", "pipe", "inherit"> | undefined;

afterAll(async () => {
  server?.kill();
  await server?.exited;
  await issuer.stop();
  rmSync(dir, { recursive: true });
});

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });

const env = { PATH: process.env.PATH, HOME: dir };

test("prints its version", () => {
  const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    version: string;
  };
  const { stdout } = Bun.spawnSync([BINARY, "--version"], { cwd: dir, env });
  expect(stdout.toString().trim()).toBe(version);
});

test("names missing settings in one line", () => {
  const { exitCode, stderr } = Bun.spawnSync([BINARY], { cwd: dir, env });
  expect(exitCode).toBe(1);
  expect(stderr.toString()).toBe(
    "wol-webui: Missing APP_URL, OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET: set it in the environment or in .env\n",
  );
});

test("runs alone with an encrypted .env", async () => {
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  writeFileSync(
    join(dir, ".env"),
    [
      `APP_URL=${origin}`,
      "HOST=127.0.0.1",
      `PORT=${port}`,
      `DATA_DIR=${join(dir, "data")}`,
      `OIDC_ISSUER=${issuer.oidc.issuer}`,
      `OIDC_CLIENT_ID=${issuer.oidc.clientId}`,
      `OIDC_CLIENT_SECRET=${issuer.oidc.clientSecret}`,
    ].join("\n"),
  );
  const encrypted = Bun.spawnSync(
    [join(ROOT, "node_modules/.bin/dotenvx"), "encrypt", "--no-armor", "--no-native"],
    { cwd: dir, env },
  );
  expect(encrypted.exitCode).toBe(0);
  expect(readFileSync(join(dir, ".env"), "utf8")).not.toContain(issuer.oidc.clientSecret);

  server = Bun.spawn([BINARY], {
    cwd: dir,
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const { value } = await server.stdout.getReader().read();
  expect(new TextDecoder().decode(value)).toContain(`listens on ${origin}`);

  const page = await fetch(origin);
  const html = await page.text();
  expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
  const script = await fetch(
    origin + (/src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? "/none.js"),
  );
  expect(script.status).toBe(200);
  expect(script.headers.get("content-type")).toContain("text/javascript");

  expect((await fetch(`${origin}/api/devices`)).status).toBe(401);
  const { cookie } = await signIn((request) => fetch(request), origin);
  const devices = await fetch(`${origin}/api/devices`, { headers: { cookie } });
  expect(await devices.json()).toEqual({ devices: [] });

  const db = new Database(join(dir, "data/wol-webui.db"), { readonly: true });
  const journal = JSON.parse(readFileSync(join(ROOT, "migrations/meta/_journal.json"), "utf8")) as {
    entries: unknown[];
  };
  expect(db.query("SELECT count(*) AS applied FROM __drizzle_migrations").get()).toEqual({
    applied: journal.entries.length,
  });
  db.close();
}, 20_000);
