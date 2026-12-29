import { createSocket } from "node:dgram";
import { once } from "node:events";

import { expect, test } from "vite-plus/test";

import { magicPacket, sendMagicPacket } from "./magic-packet.ts";

const MAC = "AA:BB:CC:DD:EE:0F";
const EXPECTED = "ff".repeat(6) + "aabbccddee0f".repeat(16);

test("magicPacket is six 0xFF bytes and the MAC 16 times", () => {
  expect(magicPacket(MAC).toString("hex")).toBe(EXPECTED);
});

// 127.255.255.255 is loopback's broadcast address: it needs SO_BROADCAST and never leaves the host.
test.each(["127.0.0.1", "127.255.255.255"])(
  "sendMagicPacket reaches %s three times",
  async (address) => {
    const receiver = createSocket("udp4");
    receiver.bind(0, "0.0.0.0");
    await once(receiver, "listening");
    const received: string[] = [];
    const done = new Promise<void>((resolve) => {
      receiver.on("message", (message) => {
        received.push(message.toString("hex"));
        if (received.length === 3) {
          resolve();
        }
      });
    });
    await sendMagicPacket({ mac: MAC, address, port: receiver.address().port });
    await done;
    receiver.close();
    expect(received).toEqual([EXPECTED, EXPECTED, EXPECTED]);
  },
);
