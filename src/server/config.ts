import { homedir } from "node:os";
import { join } from "node:path";

import { z } from "zod";

/** A setting the person running the server can fix. Its message never holds a value. */
export class ConfigError extends Error {}

export const envSchema = z.object({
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
  XDG_DATA_HOME: z.string().optional(),
  DATA_DIR: z.string().optional(),
  OIDC_ISSUER: z.url({ protocol: /^https?$/, error: "must be an http:// or https:// address" }),
  OIDC_CLIENT_ID: z.string(),
  OIDC_CLIENT_SECRET: z.string(),
});

// Only called without DATA_DIR: homedir() throws for the user systemd makes for the service.
const defaultDataDir = (dataHome = join(homedir(), ".local/share")) => join(dataHome, "wol-webui");

/** Reads the settings from environment variables; an empty one counts as not set. */
export const loadConfig = (environment: Record<string, string | undefined>) => {
  const env = Object.fromEntries(Object.entries(environment).filter(([, value]) => value));
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const missing = Object.keys(envSchema.shape).filter(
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
    dataDir: data.DATA_DIR ?? defaultDataDir(data.XDG_DATA_HOME),
    oidc: {
      issuer: data.OIDC_ISSUER,
      clientId: data.OIDC_CLIENT_ID,
      clientSecret: data.OIDC_CLIENT_SECRET,
    },
  };
};

export type Config = ReturnType<typeof loadConfig>;
