import type { Neighbour } from "../shared/neighbours.ts";
import type { Db } from "./db/client.ts";
import { devices } from "./db/schema.ts";
import type { ArpEntry } from "./network/arp.ts";
import { type Interfaces, isVirtual, toNumber } from "./network/ipv4.ts";
import { makerOf } from "./network/maker.ts";
import type { NodeStatus } from "./network/netbios.ts";
import type { Sweeper } from "./network/sweep.ts";

const SWEEP_AFTER = 30_000;
const NAME_LASTS = 5 * 60_000;

export type NeighbourNetwork = {
  readArp: () => Promise<ArpEntry[]>;
  readGateways: () => Promise<string[]>;
  networkInterfaces: () => Interfaces;
  nodeStatus: (ip: string) => Promise<NodeStatus | null>;
  reverseName: (ip: string, server: string) => Promise<string | null>;
};

const rank = ({ name, maker }: Neighbour) => (name ? 0 : maker ? 1 : 2);

/** Finds the machines of the local network that could be added as devices. */
export const createNeighbours = (db: Db, network: NeighbourNetwork, sweeper: Sweeper) => {
  const names = new Map<string, { name: string | null; at: number }>();
  let looking: Promise<void> | null = null;

  const find = async () => {
    const [table, gateways] = await Promise.all([network.readArp(), network.readGateways()]);
    const own = Object.values(network.networkInterfaces()).flatMap((infos = []) => infos);
    // By MAC, so that a second address of the router or of this machine is left out as well.
    const seen = new Set([
      ...own.map(({ mac }) => mac.toUpperCase()),
      ...table.filter(({ ip }) => gateways.includes(ip)).map(({ mac }) => mac),
      ...db
        .select({ mac: devices.mac })
        .from(devices)
        .all()
        .map(({ mac }) => mac),
    ]);
    return table
      .filter(({ device }) => !isVirtual(device))
      .toSorted((a, b) => toNumber(a.ip) - toNumber(b.ip))
      .filter(({ mac }) => !seen.has(mac) && seen.add(mac));
  };

  const needsName = ({ mac }: ArpEntry) => Date.now() - (names.get(mac)?.at ?? 0) >= NAME_LASTS;

  const lookUpNames = async (entries: ArpEntry[]) => {
    const [gateway] = await network.readGateways();
    await Promise.all(
      entries.filter(needsName).map(async ({ ip, mac }) => {
        const [status, hostname] = await Promise.all([
          network.nodeStatus(ip),
          gateway ? network.reverseName(ip, gateway) : null,
        ]);
        names.set(mac, { name: status?.name ?? hostname, at: Date.now() });
      }),
    );
  };

  /** Null when there is nothing to look up. */
  const look = (known: ArpEntry[]) => {
    const sweeping = sweeper.sweep(SWEEP_AFTER);
    if (!sweeping && !known.some(needsName)) {
      return null;
    }
    const work = async () => {
      await Promise.all([lookUpNames(known), sweeping]);
      await lookUpNames(await find());
    };
    return work()
      .catch((error: unknown) => {
        console.error("Looking for neighbours failed:", error);
      })
      .finally(() => {
        looking = null;
      });
  };

  /** Answers with what is known, and looks for more in the background. */
  const list = async () => {
    const known = await find();
    const makers = await Promise.all(known.map(({ mac }) => makerOf(mac)));
    // No await from here on: a name that comes in between would go missing with `looking` false.
    looking ??= look(known);
    const neighbours = known
      .map(({ ip, mac }, index): Neighbour => ({
        ip,
        mac,
        name: names.get(mac)?.name ?? null,
        maker: makers[index] ?? null,
      }))
      // The sort is stable, so each group stays ordered by address.
      .toSorted((a, b) => rank(a) - rank(b));
    return { neighbours, looking: looking !== null };
  };

  return { list };
};

export type Neighbours = ReturnType<typeof createNeighbours>;
