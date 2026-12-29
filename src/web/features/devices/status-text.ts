import type { Device } from "@/shared/devices.ts";

const MINUTE = 60_000;
const UNITS = [
  { unit: "day", ms: 24 * 60 * MINUTE },
  { unit: "hour", ms: 60 * MINUTE },
  { unit: "minute", ms: MINUTE },
] as const;

/** `2 hours`, in the largest unit that fits; null under a minute. */
export const formatDuration = (ms: number) => {
  const fit = UNITS.find((entry) => ms >= entry.ms);
  return fit
    ? new Intl.NumberFormat("en", {
        style: "unit",
        unit: fit.unit,
        unitDisplay: "long",
      }).format(Math.floor(ms / fit.ms))
    : null;
};

/** `1:05` */
export const formatElapsed = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export const statusText = (device: Device, now: number) => {
  if (device.status === "online") {
    return device.ip ? `On, ${device.ip}` : "On";
  }
  if (device.status === "waking") {
    return `Waking up, ${formatElapsed(now - (device.wakeRequestedAt ?? now))}`;
  }
  if (device.status === "unanswered") {
    return "No answer. Is Wake-on-LAN on in its BIOS?";
  }
  if (device.lastSeenAt === null) {
    return "Not seen yet";
  }
  const duration = formatDuration(now - device.lastSeenAt);
  return duration ? `Off for ${duration}` : "Off";
};
