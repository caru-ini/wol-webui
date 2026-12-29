import type { Device, DeviceStatus } from "../shared/devices.ts";
import type { DeviceRow } from "./db/schema.ts";

const WAKING_FOR = 2 * 60_000;

/** Worked out from stored times instead of a timer, so a restart cannot leave a device waking. */
export const deviceStatus = (
  {
    online,
    lastSeenAt,
    wakeRequestedAt,
  }: Pick<DeviceRow, "online" | "lastSeenAt" | "wakeRequestedAt">,
  now: number,
): DeviceStatus => {
  if (online) {
    return "online";
  }
  const unseen = wakeRequestedAt !== null && (lastSeenAt === null || lastSeenAt < wakeRequestedAt);
  if (!unseen) {
    return "offline";
  }
  return now - wakeRequestedAt < WAKING_FOR ? "waking" : "unanswered";
};

export const toDevice = (row: DeviceRow): Device => ({
  id: row.id,
  name: row.name,
  mac: row.mac,
  address: row.address,
  port: row.port,
  status: deviceStatus(row, Date.now()),
  ip: row.ip,
  lastSeenAt: row.lastSeenAt,
  wakeRequestedAt: row.wakeRequestedAt,
});
