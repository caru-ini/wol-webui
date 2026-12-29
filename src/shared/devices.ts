import { z } from "zod";

export const LIMITED_BROADCAST = "255.255.255.255";
export const DEFAULT_WAKE_PORT = 9;

const MAC = /^[0-9a-f]{2}([:-]?)(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/i;

/** `AA:BB:CC:DD:EE:FF` from colons, hyphens, or bare hex; null when it is not a MAC address. */
export const normalizeMac = (value: string) => {
  const text = value.trim();
  if (!MAC.test(text)) {
    return null;
  }
  const hex = text.replaceAll(/[:-]/g, "").toUpperCase();
  return hex.match(/../g)?.join(":") ?? null;
};

/** The body of `POST /api/devices` and `PUT /api/devices/:id`. */
export const deviceInputSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(64, "Use 64 characters or fewer"),
  mac: z.string().transform((value, context) => {
    const mac = normalizeMac(value);
    if (mac === null) {
      context.addIssue({ code: "custom", message: "Enter a MAC address like AA:BB:CC:DD:EE:FF" });
      return z.NEVER;
    }
    return mac;
  }),
  address: z.ipv4("Enter an IPv4 address like 192.168.1.255").default(LIMITED_BROADCAST),
  port: z
    .int("Enter a port from 1 to 65535")
    .min(1, "Enter a port from 1 to 65535")
    .max(65_535, "Enter a port from 1 to 65535")
    .default(DEFAULT_WAKE_PORT),
});

export type DeviceInput = z.input<typeof deviceInputSchema>;

/** `unanswered`: woken more than two minutes ago and not seen since. */
export type DeviceStatus = "online" | "waking" | "unanswered" | "offline";

export type Device = {
  id: string;
  name: string;
  mac: string;
  /** Where the magic packet goes, not where the device answers. */
  address: string;
  port: number;
  status: DeviceStatus;
  /** Where it last answered. */
  ip: string | null;
  lastSeenAt: number | null;
  wakeRequestedAt: number | null;
};
