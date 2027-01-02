import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Db, openDatabase } from "./db/client.ts";
import { devices } from "./db/schema.ts";
import { createMonitor } from "./monitor.ts";
import { type NeighbourNetwork, createNeighbours } from "./neighbours.ts";
import type { ArpEntry } from "./network/arp.ts";
import { createSweeper } from "./network/sweep.ts";

const START = new Date("2026-01-01T00:00:00Z").getTime();
const GATEWAY = "192.0.2.1";

let dir: string;
let db: Db;
beforeEach(() => {
  setSystemTime(START);
  dir = mkdtempSync(join(tmpdir(), "wol-neighbours-"));
  db = openDatabase(dir);
});
afterEach(() => {
  setSystemTime();
  rmSync(dir, { recursive: true });
});

const at = (host: number, mac: string, device = "eth0"): ArpEntry => ({
  ip: `192.0.2.${host}`,
  mac,
  device,
});

const network = (table: ArpEntry[], changes: Partial<NeighbourNetwork> = {}): NeighbourNetwork => ({
  readArp: () => Promise.resolve([...table]),
  readGateways: () => Promise.resolve([GATEWAY]),
  networkInterfaces: () => ({}),
  nodeStatus: () => Promise.resolve(null),
  reverseName: () => Promise.resolve(null),
  ...changes,
});

const quiet = () => createSweeper(() => Promise.resolve());

/** Polls as the UI does. */
const settled = async ({ list }: ReturnType<typeof createNeighbours>) => {
  for (;;) {
    const result = await list();
    if (!result.looking) {
      return result.neighbours;
    }
    await Bun.sleep(1);
  }
};

const save = (mac: string) => {
  db.insert(devices)
    .values({ id: mac, name: "NAS", mac, address: "127.0.0.1", port: 9, createdAt: 0 })
    .run();
};

test("puts named machines first, then known makers, each by address", async () => {
  const table = [
    at(30, "02:00:00:00:00:30"),
    at(100, "02:00:00:00:00:64"),
    at(9, "00:1A:11:00:00:09"),
    at(20, "02:00:00:00:00:20"),
    at(8, "02:00:00:00:00:08"),
  ];
  const neighbours = createNeighbours(
    db,
    network(table, {
      nodeStatus: (ip) => Promise.resolve(ip === "192.0.2.100" ? { name: "PC" } : null),
      reverseName: (ip, server) =>
        Promise.resolve(
          server === GATEWAY && ["192.0.2.20", "192.0.2.100"].includes(ip) ? "printer" : null,
        ),
    }),
    quiet(),
  );
  expect(await settled(neighbours)).toEqual([
    { ip: "192.0.2.20", mac: "02:00:00:00:00:20", name: "printer", maker: null },
    { ip: "192.0.2.100", mac: "02:00:00:00:00:64", name: "PC", maker: null },
    { ip: "192.0.2.9", mac: "00:1A:11:00:00:09", name: null, maker: "Google, Inc." },
    { ip: "192.0.2.8", mac: "02:00:00:00:00:08", name: null, maker: null },
    { ip: "192.0.2.30", mac: "02:00:00:00:00:30", name: null, maker: null },
  ]);
});

test("leaves out saved devices, the gateway, this machine, and virtual interfaces", async () => {
  save("02:00:00:00:00:02");
  const table = [
    at(1, "02:00:00:00:00:01"),
    at(2, "02:00:00:00:00:02"),
    at(3, "02:00:00:00:00:03"),
    at(4, "02:00:00:00:00:04", "docker0"),
    at(5, "02:00:00:00:00:05"),
    // The same machine again, and the router's second address.
    at(6, "02:00:00:00:00:05"),
    at(7, "02:00:00:00:00:01"),
  ];
  const own = { address: "192.0.2.3", netmask: "255.255.255.0", internal: false, cidr: null };
  const neighbours = createNeighbours(
    db,
    network(table, {
      networkInterfaces: () => ({ eth1: [{ ...own, family: "IPv4", mac: "02:00:00:00:00:03" }] }),
    }),
    quiet(),
  );
  expect((await settled(neighbours)).map(({ ip }) => ip)).toEqual(["192.0.2.5"]);
});

test("is looking until the scan is over and the names of what it found are in", async () => {
  const table = [at(10, "02:00:00:00:00:10")];
  const sweep = Promise.withResolvers<void>();
  const name = Promise.withResolvers<{ name: string }>();
  const neighbours = createNeighbours(
    db,
    network(table, {
      nodeStatus: (ip) => (ip === "192.0.2.11" ? name.promise : Promise.resolve(null)),
    }),
    createSweeper(() => sweep.promise),
  );
  neighbours.scan();
  expect(await neighbours.list()).toMatchObject({ looking: true, neighbours: [{ name: null }] });
  await Bun.sleep(5);
  expect(await neighbours.list()).toMatchObject({ looking: true });

  table.push(at(11, "02:00:00:00:00:11"));
  sweep.resolve();
  await Bun.sleep(5);
  expect(await neighbours.list()).toMatchObject({ looking: true });
  name.resolve({ name: "PC" });
  await Bun.sleep(5);
  expect(await neighbours.list()).toMatchObject({
    looking: false,
    neighbours: [{ name: "PC" }, { name: null }],
  });
});

test("is still looking when the scan ends while the list is being read", async () => {
  const sweep = Promise.withResolvers<void>();
  const table = Promise.withResolvers<ArpEntry[]>();
  const neighbours = createNeighbours(
    db,
    network([], { readArp: () => table.promise }),
    createSweeper(() => sweep.promise),
  );
  neighbours.scan();
  const reading = neighbours.list();
  sweep.resolve();
  await Bun.sleep(1);
  table.resolve([]);
  expect(await reading).toEqual({ looking: true, neighbours: [] });
  expect(await neighbours.list()).toEqual({ looking: false, neighbours: [] });
});

test("sweeps only for a scan, and keeps names for some minutes", async () => {
  let sweeps = 0;
  let asked = 0;
  const neighbours = createNeighbours(
    db,
    network([at(10, "02:00:00:00:00:10")], {
      nodeStatus: () => {
        asked += 1;
        return Promise.resolve(null);
      },
    }),
    createSweeper(() => {
      sweeps += 1;
      return Promise.resolve();
    }),
  );
  await settled(neighbours);
  expect([sweeps, asked]).toEqual([0, 1]);
  neighbours.scan();
  neighbours.scan();
  await settled(neighbours);
  expect([sweeps, asked]).toEqual([1, 1]);
  setSystemTime(START + 5 * 60_000);
  await settled(neighbours);
  expect([sweeps, asked]).toEqual([1, 2]);
});

test("shares one sweep with the monitor", async () => {
  save("02:00:00:00:00:02");
  let sweeps = 0;
  const running = Promise.withResolvers<void>();
  const sweeper = createSweeper(() => {
    sweeps += 1;
    return running.promise;
  });
  const monitor = createMonitor(
    db,
    {
      findIps: () => Promise.resolve([]),
      ping: () => Promise.resolve(false),
      nodeStatus: () => Promise.resolve(null),
    },
    sweeper,
  );
  const check = monitor.checkDue();
  const neighbours = createNeighbours(db, network([]), sweeper);
  await Bun.sleep(1);
  neighbours.scan();
  expect(await neighbours.list()).toEqual({ looking: true, neighbours: [] });
  running.resolve();
  await check;
  await settled(neighbours);
  expect(sweeps).toBe(1);
});
