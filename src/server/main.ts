import { networkInterfaces } from "node:os";

import { createApp } from "./app.ts";
import { ConfigError, loadConfig } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { embeddedDir } from "./embedded.ts";
import { createMonitor } from "./monitor.ts";
import { createNeighbours } from "./neighbours.ts";
import { findIps, readArp } from "./network/arp.ts";
import { reverseName } from "./network/dns.ts";
import { readGateways } from "./network/gateway.ts";
import { nodeStatus } from "./network/netbios.ts";
import { ping } from "./network/ping.ts";
import { createSweeper, sweep } from "./network/sweep.ts";
import { VERSION } from "./version.ts";

const USAGE = `wol-webui ${VERSION}: a Wake-on-LAN web UI

Usage: wol-webui [--version | --help]

Settings come from the environment, then from .env in the current directory. A .env encrypted with
dotenvx is decrypted with DOTENV_PRIVATE_KEY, or with the .env.keys next to it.

  APP_URL             where browsers open it, such as http://192.168.1.10:3030 (required)
  OIDC_ISSUER         the OpenID Connect provider (required)
  OIDC_CLIENT_ID      (required)
  OIDC_CLIENT_SECRET  (required)
  HOST                the address to listen on (default 0.0.0.0)
  PORT                (default 3030)
  DATA_DIR            where the database goes (default ~/.local/share/wol-webui)

https://github.com/caru-ini/wol-webui
`;

const serve = async () => {
  const config = loadConfig(process.env, process.cwd());
  const db = openDatabase(config.dataDir);
  const sweeper = createSweeper(sweep);
  const monitor = createMonitor(db, { findIps, ping, nodeStatus }, sweeper);
  const neighbours = createNeighbours(
    db,
    { readArp, readGateways, networkInterfaces, nodeStatus, reverseName },
    sweeper,
  );
  const webRoot = embeddedDir("web", "../../dist/web");
  const app = await createApp({ config, db, monitor, neighbours, webRoot });
  const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.fetch });
  console.log(`wol-webui ${VERSION} listens on ${server.url.origin}, open ${config.origin}`);
  await monitor.run();
};

const [flag] = process.argv.slice(2);
if (flag === "--version") {
  console.log(VERSION);
} else if (flag === "--help") {
  process.stdout.write(USAGE);
} else if (flag === undefined) {
  try {
    await serve();
  } catch (error) {
    if (!(error instanceof ConfigError)) {
      throw error;
    }
    console.error(`wol-webui: ${error.message}`);
    process.exitCode = 1;
  }
} else {
  process.stderr.write(`Unknown option ${flag}\n\n${USAGE}`);
  process.exitCode = 1;
}
