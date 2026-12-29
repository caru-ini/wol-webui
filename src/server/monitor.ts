import { setTimeout as sleep } from "node:timers/promises";

import { and, eq } from "drizzle-orm";

import type { Db } from "./db/client.ts";
import { type DeviceRow, devices } from "./db/schema.ts";
import type { NodeStatus } from "./network/netbios.ts";
import type { Sweeper } from "./network/sweep.ts";
import { deviceStatus } from "./status.ts";

const TICK = 3000;
const CHECK_EVERY = 30_000;
const SWEEP_EVERY = 3 * 60_000;

export type Network = {
  findIps: (mac: string) => Promise<string[]>;
  ping: (ip: string) => Promise<boolean>;
  /** Null when nothing answered. */
  nodeStatus: (ip: string) => Promise<NodeStatus | null>;
};

/** Finds out which devices are awake and writes it to the database. */
export const createMonitor = (db: Db, network: Network, sweeper: Sweeper) => {
  const running = new Map<string, Promise<void>>();
  const checkedAt = new Map<string, number>();
  const sweptAt = new Map<string, number>();

  const discover = async ({ id, mac, ip }: DeviceRow) => {
    if (ip) {
      // Makes the kernel ask for the MAC at the last known address, which is cheaper than a sweep.
      await network.ping(ip);
      const ips = await network.findIps(mac);
      if (ips.length > 0) {
        return ips;
      }
    }
    if (Date.now() - (sweptAt.get(id) ?? 0) < SWEEP_EVERY) {
      return [];
    }
    sweptAt.set(id, Date.now());
    await sweeper.sweep();
    return network.findIps(mac);
  };

  /** Asks in two ways at once, as Windows' firewall can drop ping and still let NetBIOS through. */
  const isAwake = (ip: string) =>
    Promise.any(
      [network.ping(ip), network.nodeStatus(ip)].map(async (answer) => {
        if (!(await answer)) {
          throw new Error("No answer");
        }
      }),
    ).then(
      () => true,
      () => false,
    );

  const probe = async (device: DeviceRow) => {
    const known = await network.findIps(device.mac);
    const ips = known.length > 0 ? known : await discover(device);
    // An ARP entry is not enough: a sleeping network card can go on answering ARP.
    const answers = await Promise.all(ips.map(isAwake));
    const ip = ips.find((_, index) => answers[index]);
    db.update(devices)
      .set(ip ? { online: true, ip, lastSeenAt: Date.now() } : { online: false })
      // The MAC may have been edited while this ran.
      .where(and(eq(devices.id, device.id), eq(devices.mac, device.mac)))
      .run();
    checkedAt.set(device.id, Date.now());
  };

  /** Joins the check of this device that is already running, if there is one. */
  const check = (device: DeviceRow) => {
    const current = running.get(device.id);
    if (current) {
      return current;
    }
    const started = probe(device).finally(() => running.delete(device.id));
    running.set(device.id, started);
    return started;
  };

  /** Checks the devices whose turn it is: a waking one on every tick, the others every 30 seconds. */
  const checkDue = async () => {
    const now = Date.now();
    const due = db
      .select()
      .from(devices)
      .all()
      .filter(
        (device) =>
          deviceStatus(device, now) === "waking" ||
          now - (checkedAt.get(device.id) ?? 0) >= CHECK_EVERY,
      );
    await Promise.all(due.map(check));
  };

  const run = async () => {
    for (;;) {
      try {
        await checkDue();
      } catch (error) {
        console.error("Checking the devices failed:", error);
      }
      await sleep(TICK);
    }
  };

  return { check, checkDue, run };
};

export type Monitor = ReturnType<typeof createMonitor>;
