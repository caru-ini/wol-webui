import type { NetworkInterfaceInfo } from "node:os";

import { describe, expect, test } from "vite-plus/test";

import { broadcastAddresses, lanAddress, neighbourAddresses } from "./ipv4.ts";
import { wakeTargets } from "./magic-packet.ts";

const ipv4 = (address: string, netmask: string, internal = false): NetworkInterfaceInfo[] => [
  { address, netmask, internal, family: "IPv4", mac: "02:00:00:00:00:01", cidr: null },
];

const host = {
  lo: ipv4("127.0.0.1", "255.0.0.0", true),
  eth0: ipv4("10.1.2.5", "255.255.255.248"),
  docker0: ipv4("172.17.0.1", "255.255.0.0"),
  "br-0a1b2c": ipv4("172.18.0.1", "255.255.255.0"),
  tailscale0: ipv4("100.64.0.1", "255.255.255.255"),
};

describe("broadcastAddresses", () => {
  test("covers every subnet but loopback and point-to-point ones", () => {
    expect(broadcastAddresses(host)).toEqual(["10.1.2.7", "172.17.255.255", "172.18.0.255"]);
  });

  test("goes with 255.255.255.255 only", () => {
    expect(wakeTargets("255.255.255.255", host)).toEqual([
      "255.255.255.255",
      "10.1.2.7",
      "172.17.255.255",
      "172.18.0.255",
    ]);
    expect(wakeTargets("10.1.2.7", host)).toEqual(["10.1.2.7"]);
  });
});

test("lanAddress skips loopback, containers, and VPNs", () => {
  expect(lanAddress(host)).toBe("10.1.2.5");
  // A machine that hosts VMs can have its address on a bridge.
  expect(lanAddress({ vmbr0: ipv4("10.1.2.9", "255.255.255.0") })).toBe("10.1.2.9");
  expect(lanAddress({ lo: host.lo })).toBeUndefined();
});

describe("neighbourAddresses", () => {
  test("lists the other hosts of real subnets", () => {
    expect(neighbourAddresses(host)).toEqual([
      "10.1.2.1",
      "10.1.2.2",
      "10.1.2.3",
      "10.1.2.4",
      "10.1.2.6",
    ]);
  });

  test("stops at /22", () => {
    expect(neighbourAddresses({ eth0: ipv4("192.168.5.9", "255.255.252.0") })).toHaveLength(1021);
    expect(neighbourAddresses({ eth0: ipv4("192.168.5.9", "255.255.248.0") })).toEqual([]);
  });
});
