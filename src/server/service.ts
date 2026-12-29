import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { networkInterfaces } from "node:os";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { parseEnv } from "node:util";

import unit from "../../contrib/systemd/wol-webui.service" with { type: "text" };
import { ConfigError, envSchema, loadConfig } from "./config.ts";
import { isCompiled } from "./embedded.ts";
import { lanAddress } from "./network/ipv4.ts";

const NAME = "wol-webui";
const BINARY = `/usr/local/bin/${NAME}`;
const UNIT = `/etc/systemd/system/${NAME}.service`;
const SETTINGS = `/etc/${NAME}.env`;
// systemd keeps the data of a DynamicUser in private/ and links to it.
const DATA = [`/var/lib/${NAME}`, `/var/lib/private/${NAME}`];

type Setting = "APP_URL" | "OIDC_ISSUER" | "OIDC_CLIENT_ID" | "OIDC_CLIENT_SECRET";

const checkHost = () => {
  if (process.getuid?.() !== 0) {
    throw new ConfigError("Run this as root");
  }
  if (!existsSync("/run/systemd/system")) {
    throw new ConfigError("This needs a machine that runs systemd");
  }
};

const systemctl = (...args: string[]) => {
  execFileSync("systemctl", args, { stdio: ["ignore", "ignore", "inherit"] });
};

const ask = async (question: string, secret: boolean) => {
  if (secret) {
    process.stdout.write(question);
  }
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const prompt = createInterface({
    input: process.stdin,
    output: secret ? silent : process.stdout,
    terminal: true,
  });
  prompt.on("SIGINT", () => process.exit(130));
  const answer = await prompt.question(secret ? "" : question);
  prompt.close();
  if (secret) {
    process.stdout.write("\n");
  }
  return answer.trim();
};

const problemWith = (name: Setting, value: string) =>
  value.includes("'")
    ? "must not have a ' in it"
    : envSchema.shape[name].safeParse(value).error?.issues[0]?.message;

/** From the environment, else what is saved already, else from the person at the terminal. */
const readSetting = async (
  name: Setting,
  saved: Record<string, string | undefined>,
  question: string,
  fallback = "",
) => {
  const given = process.env[name] || saved[name];
  if (given) {
    const problem = problemWith(name, given);
    if (problem) {
      throw new ConfigError(`${name} ${problem}`);
    }
    return given;
  }
  if (!process.stdin.isTTY) {
    throw new ConfigError(`Missing ${name}: set it in the environment, or run this in a terminal`);
  }
  for (;;) {
    const label = fallback ? `${question} [${fallback}]: ` : `${question}: `;
    const answer = (await ask(label, name === "OIDC_CLIENT_SECRET")) || fallback;
    const problem = answer ? problemWith(name, answer) : "is needed";
    if (!problem) {
      return answer;
    }
    console.log(`  It ${problem}`);
  }
};

const configure = async () => {
  const saved = existsSync(SETTINGS) ? parseEnv(readFileSync(SETTINGS, "utf8")) : {};
  const address = lanAddress(networkInterfaces());
  const appUrl = await readSetting(
    "APP_URL",
    saved,
    "Address to open it at",
    address && `http://${address}:3030`,
  );
  if (!saved.OIDC_CLIENT_ID) {
    console.log(`
In your OpenID Connect provider, such as Pocket ID, add a client with
  callback URL  ${new URL("/auth/callback", appUrl).href}
  PKCE on, public client off, and the groups that may use it
`);
  }
  const settings = {
    ...saved,
    APP_URL: appUrl,
    OIDC_ISSUER: await readSetting("OIDC_ISSUER", saved, "Provider address"),
    OIDC_CLIENT_ID: await readSetting("OIDC_CLIENT_ID", saved, "Client ID"),
    OIDC_CLIENT_SECRET: await readSetting("OIDC_CLIENT_SECRET", saved, "Client secret"),
  };
  const config = loadConfig(settings);
  // In single quotes systemd and parseEnv both take a value as it is.
  const lines = Object.entries(settings).map(([name, value]) => `${name}='${value}'\n`);
  writeFileSync(SETTINGS, lines.join(""), { mode: 0o600 });
  chmodSync(SETTINGS, 0o600);
  return config;
};

const answers = async (host: string, port: number) => {
  const address = host === "0.0.0.0" ? "127.0.0.1" : host;
  for (let tries = 0; tries < 20; tries += 1) {
    await sleep(500);
    const up = await fetch(`http://${address}:${port}/signin`).then(
      ({ ok }) => ok,
      () => false,
    );
    if (up) {
      return true;
    }
  }
  return false;
};

/** Sets this binary up as a systemd service, or updates the one that is there. */
export const installService = async () => {
  checkHost();
  if (!isCompiled) {
    throw new ConfigError("Run the built binary, not the source");
  }
  const { origin, host, port } = await configure();

  if (!existsSync(BINARY) || realpathSync(process.execPath) !== realpathSync(BINARY)) {
    // Renamed into place, as a running binary cannot be written to.
    copyFileSync(process.execPath, `${BINARY}.new`);
    chmodSync(`${BINARY}.new`, 0o755);
    renameSync(`${BINARY}.new`, BINARY);
  }
  writeFileSync(UNIT, unit);
  systemctl("daemon-reload");
  systemctl("enable", NAME);
  systemctl("restart", NAME);

  if (!(await answers(host, port))) {
    spawnSync("journalctl", ["-u", NAME, "-n", "20", "--no-pager"], { stdio: "inherit" });
    throw new ConfigError("The service does not answer. Its last messages are above");
  }
  console.log(`wol-webui runs, now and after every boot: ${origin}`);
};

/** Undoes `installService`. The settings and the devices go only with `purge`. */
export const uninstallService = (purge: boolean) => {
  checkHost();
  if (existsSync(UNIT)) {
    systemctl("disable", "--now", NAME);
    rmSync(UNIT);
    systemctl("daemon-reload");
  }
  rmSync(BINARY, { force: true });
  const kept = [SETTINGS, ...DATA].filter((path) => existsSync(path));
  if (purge) {
    for (const path of kept) {
      rmSync(path, { recursive: true, force: true });
    }
  }
  console.log(
    purge || kept.length === 0
      ? "wol-webui is gone, with its settings and devices"
      : `wol-webui is gone. Its settings and devices are still in ${SETTINGS} and ${DATA[0]}; service uninstall --purge deletes them too`,
  );
};
