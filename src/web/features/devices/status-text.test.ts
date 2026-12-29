import { describe, expect, test } from "vite-plus/test";

import type { Device } from "@/shared/devices.ts";

import { statusText } from "./status-text.ts";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

const device = (over: Partial<Device>): Device => ({
  id: "1",
  name: "Office PC",
  mac: "AA:BB:CC:DD:EE:0F",
  address: "255.255.255.255",
  port: 9,
  status: "offline",
  ip: null,
  lastSeenAt: null,
  wakeRequestedAt: null,
  ...over,
});

describe("statusText", () => {
  test.each([
    [device({}), "Not seen yet"],
    [device({ lastSeenAt: NOW - 30_000 }), "Off"],
    [device({ lastSeenAt: NOW - MINUTE }), "Off for 1 minute"],
    [device({ lastSeenAt: NOW - 119 * MINUTE }), "Off for 1 hour"],
    [device({ lastSeenAt: NOW - 50 * 60 * MINUTE }), "Off for 2 days"],
    [device({ status: "online", ip: "192.0.2.10" }), "On, 192.0.2.10"],
    [device({ status: "waking", wakeRequestedAt: NOW - 65_000 }), "Waking up, 1:05"],
    // The server's clock may be ahead of the browser's.
    [device({ status: "waking", wakeRequestedAt: NOW + 5000 }), "Waking up, 0:00"],
  ])("%#", (value, text) => {
    expect(statusText(value, NOW)).toBe(text);
  });
});
