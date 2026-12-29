import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test } from "vite-plus/test";

import { loadConfig } from "./config.ts";

const env = {
  APP_URL: "http://192.0.2.1:3030/",
  OIDC_ISSUER: "https://id.example.com",
  OIDC_CLIENT_ID: "wol",
  OIDC_CLIENT_SECRET: "hunter2",
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "wol-config-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true });
});

test("reads .env, and lets the environment win", () => {
  writeFileSync(join(dir, ".env"), 'PORT=4000\nHOST="127.0.0.1"\nDATA_DIR=\n');
  expect(loadConfig({ ...env, PORT: "5000", XDG_DATA_HOME: "/data" }, dir)).toEqual({
    origin: "http://192.0.2.1:3030",
    host: "127.0.0.1",
    port: 5000,
    dataDir: "/data/wol-webui",
    oidc: { issuer: "https://id.example.com", clientId: "wol", clientSecret: "hunter2" },
  });
});

test("names what is missing", () => {
  expect(() =>
    loadConfig({ ...env, OIDC_CLIENT_ID: "", OIDC_CLIENT_SECRET: undefined }, dir),
  ).toThrow("Missing OIDC_CLIENT_ID, OIDC_CLIENT_SECRET: set it in the environment or in .env");
});

test.each([
  [{ PORT: "70000" }, "PORT must be a port from 1 to 65535"],
  [{ APP_URL: "wol.example.com" }, "APP_URL must be an http:// or https:// address"],
  [{ APP_URL: "https://example.com/wol" }, "APP_URL must not have a path"],
])("rejects %j", (change, message) => {
  expect(() => loadConfig({ ...env, ...change }, dir)).toThrow(message);
});

test("says why an encrypted value cannot be used", () => {
  const encrypted = { ...env, OIDC_CLIENT_SECRET: "encrypted:BDs0ZW" };
  expect(() => loadConfig(encrypted, dir)).toThrow(
    "Cannot decrypt OIDC_CLIENT_SECRET: set DOTENV_PRIVATE_KEY or put .env.keys next to .env",
  );
});
