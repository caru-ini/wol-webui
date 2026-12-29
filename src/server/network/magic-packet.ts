import { networkInterfaces } from "node:os";

import { LIMITED_BROADCAST } from "../../shared/devices.ts";
import { type Interfaces, broadcastAddresses } from "./ipv4.ts";
import { send, withUdpSocket } from "./udp.ts";

const REPEAT = 3;

/** Six 0xFF bytes, then the MAC 16 times. */
export const magicPacket = (mac: string) => {
  const address = Buffer.from(mac.replaceAll(":", ""), "hex");
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => address)]);
};

/**
 * The kernel sends 255.255.255.255 out of one interface, which on a host with Docker bridges can be
 * the wrong one, so every subnet's own broadcast address gets the packet as well.
 */
export const wakeTargets = (address: string, interfaces: Interfaces) =>
  address === LIMITED_BROADCAST ? [address, ...broadcastAddresses(interfaces)] : [address];

/** Throws only when the packet could not leave towards any target. */
export const sendMagicPacket = async (device: { mac: string; address: string; port: number }) => {
  const packet = magicPacket(device.mac);
  await withUdpSocket((socket) =>
    Promise.any(
      wakeTargets(device.address, networkInterfaces()).map(async (target) => {
        for (let sent = 0; sent < REPEAT; sent += 1) {
          await send(socket, packet, device.port, target);
        }
      }),
    ),
  );
};
