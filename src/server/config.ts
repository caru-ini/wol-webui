import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { parse } from "@dotenvx/dotenvx";
import { z } from "zod";

/** A setting the person running the server can fix. Its message never holds a value. */
export class ConfigError extends Error {}

const DECRYPTION_ERRORS = [
  "MISSING_PRIVATE_KEY",
  "INVALID_PRIVATE_KEY",
  "WRONG_PRIVATE_KEY",
  "MALFORMED_ENCRYPTED_DATA",
  "DECRYPTION_FAILED",
];

const envSchema = z.object({
  APP_URL: z
    .url({ protocol: /^https?$/, error: "must be an http:// or https:// address", abort: true })
    .refine((value) => new URL(value).pathname === "/", "must not have a path"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce
    .number("must be a port from 1 to 65535")
    .int("must be a port from 1 to 65535")
    .min(1, "must be a port from 1 to 65535")
    .max(65_535, "must be a port from 1 to 65535")
    .default(3030),
  XDG_DATA_HOME: z.string().default(() => join(homedir(), ".local/share")),
  DATA_DIR: z.string().optional(),
  OIDC_ISSUER: z.url({ protocol: /^https?$/, error: "must be an http:// or https:// address" }),
  OIDC_CLIENT_ID: z.string(),
  OIDC_CLIENT_SECRET: z.string(),
});

const readEnvFile = (path: string, privateKey?: string) => {
  if (!existsSync(path)) {
    return {};
  }
  // A value it cannot decrypt stays `encrypted:…`, which loadConfig reports in one line.
  const options = { processEnv: {}, privateKey, ignore: DECRYPTION_ERRORS };
  return parse(readFileSync(path, "utf8"), options);
};

const withoutEmpty = (env: Record<string, string | undefined>) =>
  Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ""),
  );

/** Reads the environment, then `.env` in `dir`, decrypted with `DOTENV_PRIVATE_KEY` or `.env.keys`. */
export const loadConfig = (environment: Record<string, string | undefined>, dir: string) => {
  const privateKey =
    environment.DOTENV_PRIVATE_KEY || readEnvFile(join(dir, ".env.keys")).DOTENV_PRIVATE_KEY;
  const env = withoutEmpty({
    ...readEnvFile(join(dir, ".env"), privateKey),
    ...withoutEmpty(environment),
  });

  const names = Object.keys(envSchema.shape);
  const encrypted = names.filter((name) => env[name]?.startsWith("encrypted:"));
  if (encrypted.length > 0) {
    throw new ConfigError(
      `Cannot decrypt ${encrypted.join(", ")}: ${privateKey ? "DOTENV_PRIVATE_KEY does not match .env" : "set DOTENV_PRIVATE_KEY or put .env.keys next to .env"}`,
    );
  }

  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const missing = names.filter(
      (name) => env[name] === undefined && parsed.error.issues.some(({ path }) => path[0] === name),
    );
    const [issue] = parsed.error.issues;
    throw new ConfigError(
      missing.length > 0
        ? `Missing ${missing.join(", ")}: set it in the environment or in .env`
        : `${issue?.path.join(".")} ${issue?.message}`,
    );
  }
  const { data } = parsed;
  return {
    origin: new URL(data.APP_URL).origin,
    host: data.HOST,
    port: data.PORT,
    dataDir: data.DATA_DIR ?? join(data.XDG_DATA_HOME, "wol-webui"),
    oidc: {
      issuer: data.OIDC_ISSUER,
      clientId: data.OIDC_CLIENT_ID,
      clientSecret: data.OIDC_CLIENT_SECRET,
    },
  };
};

export type Config = ReturnType<typeof loadConfig>;
