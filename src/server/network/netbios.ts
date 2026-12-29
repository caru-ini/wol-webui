import { randomBytes } from "node:crypto";

import { send, withUdpSocket } from "./udp.ts";

const PORT = 137;
const TIMEOUT = 1500;

const HEADER = 12;
const NAME = 34;
const NODE_STATUS = 0x21;
const INTERNET = 0x01;

/** What a machine says about itself; the name is null when it has none to show. */
export type NodeStatus = { name: string | null };

/** A node status request (RFC 1002, 4.2.17) for `*`, which every machine takes as its own name. */
export const nodeStatusRequest = (id: Buffer) =>
  Buffer.concat([
    id,
    Buffer.from([0, 0, 0, 1, 0, 0, 0, 0, 0, 0]),
    Buffer.from(` CK${"A".repeat(30)}\0`, "latin1"),
    Buffer.from([0, NODE_STATUS, 0, INTERNET]),
  ]);

/** Reads a reply to the request with this `id`. Null when it is anything else: anyone can send one. */
export const parseNodeStatus = (reply: Buffer, id: Buffer): NodeStatus | null => {
  // The answer follows the header: its name, type, class, TTL, length, and the number of names.
  const names = HEADER + NAME + 11;
  if (
    reply.length < names ||
    !reply.subarray(0, 2).equals(id) ||
    (reply.readUInt8(2) & 0x80) === 0 ||
    reply.readUInt16BE(6) === 0 ||
    reply.readUInt16BE(HEADER + NAME) !== NODE_STATUS ||
    reply.readUInt16BE(HEADER + NAME + 2) !== INTERNET
  ) {
    return null;
  }
  // Each is 15 characters, a suffix that says what it names, and two bytes of flags.
  for (let index = 0; index < reply.readUInt8(names - 1); index += 1) {
    const entry = reply.subarray(names + index * 18, names + (index + 1) * 18);
    if (entry.length < 18) {
      break;
    }
    const group = (entry.readUInt8(16) & 0x80) !== 0;
    if (entry.readUInt8(15) === 0 && !group) {
      const name = entry.toString("latin1", 0, 15).trimEnd();
      return { name: /^[\x21-\x7e][\x20-\x7e]*$/.test(name) ? name : null };
    }
  }
  return { name: null };
};

/** Asks the machine at `ip` for its NetBIOS names; null when it does not answer. */
export const nodeStatus = (ip: string, port = PORT) =>
  withUdpSocket((socket) => {
    const id = randomBytes(2);
    return new Promise<NodeStatus | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), TIMEOUT);
      const settle = (status: NodeStatus | null) => {
        clearTimeout(timer);
        resolve(status);
      };
      socket.on("message", (reply, from) => {
        const status =
          from.address === ip && from.port === port ? parseNodeStatus(reply, id) : null;
        if (status) {
          settle(status);
        }
      });
      send(socket, nodeStatusRequest(id), port, ip).catch(() => settle(null));
    });
  });
