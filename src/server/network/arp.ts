import { readFile } from "node:fs/promises";

// ATF_COM in linux/if_arp.h: the entry has an answer, rather than waiting for one.
const COMPLETE = 0x2;

export type ArpEntry = { ip: string; mac: string; device: string };

/** The resolved entries of `/proc/net/arp`. */
export const parseArp = (table: string): ArpEntry[] =>
  table
    .split("\n")
    .slice(1)
    .flatMap((line) => {
      const [ip, , flags, mac, , device] = line.trim().split(/\s+/);
      return ip && mac && device && (Number(flags) & COMPLETE) !== 0
        ? [{ ip, mac: mac.toUpperCase(), device }]
        : [];
    });

export const readArp = async () => parseArp(await readFile("/proc/net/arp", "utf8"));

/** Every address the kernel knows for this MAC: a device that moved can have two for a while. */
export const findIps = async (mac: string) =>
  (await readArp()).filter((entry) => entry.mac === mac).map(({ ip }) => ip);
