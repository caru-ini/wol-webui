import { describe, expect, test } from "vite-plus/test";

import { deviceInputSchema, normalizeMac } from "./devices.ts";

describe("normalizeMac", () => {
  test.each(["aa:bb:cc:dd:ee:0f", "AA-BB-CC-DD-EE-0F", "aabbccddee0f", "  Aa:bB:cc:DD:ee:0F "])(
    "accepts %s",
    (value) => {
      expect(normalizeMac(value)).toBe("AA:BB:CC:DD:EE:0F");
    },
  );

  test.each([
    "",
    "aa:bb:cc:dd:ee",
    "aa:bb:cc:dd:ee:0f:11",
    "aa:bb-cc:dd-ee:0f",
    "gg:bb:cc:dd:ee:0f",
  ])("rejects %j", (value) => {
    expect(normalizeMac(value)).toBeNull();
  });
});

describe("deviceInputSchema", () => {
  const input = { name: " NAS ", mac: "aabbccddee0f" };

  test("fills in the defaults", () => {
    expect(deviceInputSchema.parse(input)).toEqual({
      name: "NAS",
      mac: "AA:BB:CC:DD:EE:0F",
      address: "255.255.255.255",
      port: 9,
    });
  });

  test.each([
    { name: " " },
    { mac: "nope" },
    { address: "example.com" },
    { address: "192.168.1.256" },
    { port: 0 },
    { port: 65_536 },
    { port: 9.5 },
  ])("rejects %j", (change) => {
    expect(deviceInputSchema.safeParse({ ...input, ...change }).success).toBe(false);
  });
});
