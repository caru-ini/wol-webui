import { expect, test } from "vite-plus/test";

import { loadConfig } from "./config.ts";

const env = {
  APP_URL: "http://192.0.2.1:3030/",
  OIDC_ISSUER: "https://id.example.com",
  OIDC_CLIENT_ID: "wol",
  OIDC_CLIENT_SECRET: "hunter2",
};

test("fills in what is empty or not set", () => {
  expect(
    loadConfig({ ...env, HOST: "127.0.0.1", PORT: "5000", DATA_DIR: "", XDG_DATA_HOME: "/data" }),
  ).toEqual({
    origin: "http://192.0.2.1:3030",
    host: "127.0.0.1",
    port: 5000,
    dataDir: "/data/wol-webui",
    oidc: { issuer: "https://id.example.com", clientId: "wol", clientSecret: "hunter2" },
  });
});

test("names what is missing", () => {
  expect(() => loadConfig({ ...env, OIDC_CLIENT_ID: "", OIDC_CLIENT_SECRET: undefined })).toThrow(
    "Missing OIDC_CLIENT_ID, OIDC_CLIENT_SECRET: set it in the environment or in .env",
  );
});

test.each([
  [{ PORT: "70000" }, "PORT must be a port from 1 to 65535"],
  [{ APP_URL: "wol.example.com" }, "APP_URL must be an http:// or https:// address"],
  [{ APP_URL: "https://example.com/wol" }, "APP_URL must not have a path"],
])("rejects %j", (change, message) => {
  expect(() => loadConfig({ ...env, ...change })).toThrow(message);
});
