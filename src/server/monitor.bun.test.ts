import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Db, openDatabase } from "./db/client.ts";
import { devices } from "./db/schema.ts";
import { createMonitor } from "./monitor.ts";
import { createSweeper } from "./network/sweep.ts";

const MAC = "AA:BB:CC:DD:EE:0F";
const START = new Date("2026-01-01T00:00:00Z").getTime();

let dir: string;
let db: Db;
beforeEach(() => {
  setSystemTime(START);
  dir = mkdtempSync(join(tmpdir(), "wol-monitor-"));
  db = openDatabase(dir);
});
afterEach(() => {
  setSystemTime();
  rmSync(dir, { recursive: true });
});

const add = (values: Partial<typeof devices.$inferInsert> = {}) => {
  db.insert(devices)
    .values({
      id: "1",
      name: "NAS",
      mac: MAC,
      address: "127.0.0.1",
      port: 9,
      createdAt: 0,
      ...values,
    })
    .run();
};
const row = () => db.select().from(devices).get();

/** A network whose ARP table and awake addresses the test sets, and that records what is asked. */
const fakeNetwork = (arp: Record<string, string>, awake: { ping?: string; netbios?: string }) => {
  const pinged: string[] = [];
  let sweeps = 0;
  return {
    pinged,
    sweeps: () => sweeps,
    findIps: (mac: string) => Promise.resolve(Object.keys(arp).filter((ip) => arp[ip] === mac)),
    ping: (ip: string) => {
      pinged.push(ip);
      return Promise.resolve(awake.ping === ip);
    },
    nodeStatus: (ip: string) => Promise.resolve(awake.netbios === ip ? { name: null } : null),
    sweep: () => {
      sweeps += 1;
      return Promise.resolve();
    },
  };
};

const monitorOf = (network: ReturnType<typeof fakeNetwork>) =>
  createMonitor(db, network, createSweeper(network.sweep));

test("an ARP entry without an answer is not online", async () => {
  add({ online: true, ip: "192.0.2.10", lastSeenAt: START - 1000 });
  const network = fakeNetwork({ "192.0.2.10": MAC }, {});
  await monitorOf(network).checkDue();
  expect(row()).toMatchObject({ online: false, ip: "192.0.2.10", lastSeenAt: START - 1000 });
});

test("an answer to NetBIOS alone is enough, as Windows can drop ping", async () => {
  add();
  await monitorOf(fakeNetwork({ "192.0.2.10": MAC }, { netbios: "192.0.2.10" })).checkDue();
  expect(row()).toMatchObject({ online: true, ip: "192.0.2.10", lastSeenAt: START });
});

test("follows a device to its new address", async () => {
  add({ ip: "192.0.2.10" });
  const network = fakeNetwork({ "192.0.2.10": MAC, "192.0.2.20": MAC }, { ping: "192.0.2.20" });
  await monitorOf(network).checkDue();
  expect(row()).toMatchObject({ online: true, ip: "192.0.2.20", lastSeenAt: START });
});

test("another machine at the last known address does not count", async () => {
  add({ ip: "192.0.2.10" });
  const network = fakeNetwork({ "192.0.2.10": "02:00:00:00:00:01" }, { ping: "192.0.2.10" });
  await monitorOf(network).checkDue();
  expect(row()).toMatchObject({ online: false });
});

test("sweeps for a missing device once every few minutes", async () => {
  add();
  const network = fakeNetwork({}, {});
  const monitor = monitorOf(network);
  await monitor.checkDue();
  setSystemTime(START + 60_000);
  await monitor.checkDue();
  expect(network.pinged).toEqual([]);
  expect(network.sweeps()).toBe(1);
  setSystemTime(START + 3 * 60_000);
  await monitor.checkDue();
  expect(network.sweeps()).toBe(2);
});

test("does not start a second check of a device while one runs", async () => {
  add();
  const network = fakeNetwork({ "192.0.2.10": MAC }, { ping: "192.0.2.10" });
  const monitor = monitorOf(network);
  await Promise.all([monitor.checkDue(), monitor.checkDue()]);
  expect(network.pinged).toEqual(["192.0.2.10"]);
});

test("checks a waking device on every tick, and others every 30 seconds", async () => {
  add();
  const network = fakeNetwork({ "192.0.2.10": MAC }, {});
  const monitor = monitorOf(network);
  await monitor.checkDue();
  setSystemTime(START + 3000);
  await monitor.checkDue();
  expect(network.pinged).toHaveLength(1);
  db.update(devices)
    .set({ wakeRequestedAt: START + 3000 })
    .run();
  await monitor.checkDue();
  expect(network.pinged).toHaveLength(2);
  db.update(devices).set({ wakeRequestedAt: null }).run();
  setSystemTime(START + 33_000);
  await monitor.checkDue();
  expect(network.pinged).toHaveLength(3);
});
