import { expect, test } from "vite-plus/test";

import { deviceStatus } from "./status.ts";

const NOW = 1_000_000_000;
const MINUTE = 60_000;

test.each([
  ["never seen", { online: false, lastSeenAt: null, wakeRequestedAt: null }, "offline"],
  ["answering", { online: true, lastSeenAt: NOW, wakeRequestedAt: null }, "online"],
  [
    "woken a minute ago",
    { online: false, lastSeenAt: null, wakeRequestedAt: NOW - MINUTE },
    "waking",
  ],
  [
    "seen before it was woken",
    { online: false, lastSeenAt: NOW - 9 * MINUTE, wakeRequestedAt: NOW - MINUTE },
    "waking",
  ],
  [
    "answered since it was woken, then stopped",
    { online: false, lastSeenAt: NOW - MINUTE / 2, wakeRequestedAt: NOW - MINUTE },
    "offline",
  ],
  [
    "woken two minutes ago without an answer",
    { online: false, lastSeenAt: null, wakeRequestedAt: NOW - 2 * MINUTE },
    "unanswered",
  ],
  [
    "still not seen days after it was woken",
    { online: false, lastSeenAt: NOW - 9000 * MINUTE, wakeRequestedAt: NOW - 8000 * MINUTE },
    "unanswered",
  ],
] as const)("%s", (_name, row, status) => {
  expect(deviceStatus(row, NOW)).toBe(status);
});
