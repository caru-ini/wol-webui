import { readFile } from "node:fs/promises";

const ANY = "00000000";

/** The default gateways in `/proc/net/route`, the preferred one first. */
export const parseGateways = (table: string) =>
  table
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([, destination, gateway, , , , , mask]) =>
        destination === ANY && mask === ANY && gateway !== ANY,
    )
    .toSorted((a, b) => Number(a[6]) - Number(b[6]))
    // The kernel prints addresses in the machine's byte order, which is little-endian on x64 and arm64.
    .map(([, , gateway = ""]) => [...Buffer.from(gateway, "hex")].toReversed().join("."));

export const readGateways = async () => parseGateways(await readFile("/proc/net/route", "utf8"));
