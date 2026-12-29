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
import { installService, uninstallService } from "./service.ts";
import { VERSION } from "./version.ts";

const USAGE = `wol-webui ${VERSION}: a Wake-on-LAN web UI

Usage:
  wol-webui                              run it here
  wol-webui service install              run it now and at every boot, or update it (as root)
  wol-webui service uninstall [--purge]  undo that; --purge deletes the settings and devices too
  wol-webui --version | --help

\`service install\` asks for its settings. Without it they come from the environment, then from .env in
the current directory:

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
  const config = loadConfig(process.env);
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

const args = process.argv.slice(2).join(" ");
const COMMANDS: Record<string, () => void | Promise<void>> = {
  "": serve,
  "service install": installService,
  "service uninstall": () => uninstallService(false),
  "service uninstall --purge": () => uninstallService(true),
  "--version": () => console.log(VERSION),
  "--help": () => console.log(USAGE),
};

const command = COMMANDS[args];
if (command) {
  try {
    await command();
  } catch (error) {
    if (!(error instanceof ConfigError)) {
      throw error;
    }
    console.error(`wol-webui: ${error.message}`);
    process.exitCode = 1;
  }
} else {
  console.error(`Unknown command: ${args}\n\n${USAGE}`);
  process.exitCode = 1;
}
