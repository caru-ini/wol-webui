import { networkInterfaces } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

import { type Interfaces, neighbourAddresses } from "./ipv4.ts";
import { send, withUdpSocket } from "./udp.ts";

const DISCARD_PORT = 9;
const BATCH = 64;

/** Sends each neighbour one small datagram, so the kernel asks for its MAC and fills the ARP table. */
export const sweep = async (interfaces: Interfaces = networkInterfaces()) => {
  const addresses = neighbourAddresses(interfaces);
  await withUdpSocket(async (socket) => {
    for (const [index, address] of addresses.entries()) {
      await send(socket, Buffer.from([0]), DISCARD_PORT, address).catch(() => {});
      if (index % BATCH === BATCH - 1) {
        await sleep(20);
      }
    }
    await sleep(1000);
  });
};

/** Lets everyone who needs a sweep share the one that is running. */
export const createSweeper = (run: () => Promise<void>) => {
  let running: Promise<void> | null = null;
  let startedAt = 0;
  return {
    /** Joins the running sweep or starts one; null when one started within `maxAge`. */
    sweep: (maxAge = 0) => {
      if (!running && Date.now() - startedAt >= maxAge) {
        startedAt = Date.now();
        running = run().finally(() => {
          running = null;
        });
      }
      return running;
    },
  };
};

export type Sweeper = ReturnType<typeof createSweeper>;
