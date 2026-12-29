import { type Socket, createSocket } from "node:dgram";
import { once } from "node:events";

import { afterEach, describe, expect, test } from "vite-plus/test";

import { nodeStatus, nodeStatusRequest, parseNodeStatus } from "./netbios.ts";

const ID = Buffer.from([0x12, 0x34]);
const GROUP = 0x80;

const entry = (name: string, suffix: number, flags = 0x04) =>
  Buffer.concat([Buffer.from(name.padEnd(15), "latin1"), Buffer.from([suffix, flags, 0])]);

const reply = (entries: Buffer[], id = ID, count = entries.length) => {
  const question = nodeStatusRequest(id);
  return Buffer.concat([
    id,
    Buffer.from([0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0]),
    question.subarray(12),
    Buffer.from([0, 0, 0, 0, 0, 1 + entries.length * 18, count]),
    ...entries,
  ]);
};

describe("parseNodeStatus", () => {
  test("takes the first name of the machine itself", () => {
    const names = [entry("WORKGROUP", 0, GROUP), entry("OFFICE PC", 0x20), entry("OFFICE PC", 0)];
    expect(parseNodeStatus(reply(names), ID)).toEqual({ name: "OFFICE PC" });
  });

  test.each([
    ["no names", reply([])],
    ["control characters", reply([entry("A\u0007B", 0)])],
    ["another encoding", reply([entry("caf\u00E9", 0)])],
    ["only spaces", reply([entry("", 0)])],
    ["more names promised than sent", reply([entry("PC", 0x20)], ID, 255)],
    ["a name cut short", reply([entry("PC", 0)]).subarray(0, -1)],
  ])("is an answer without a name: %s", (_name, message) => {
    expect(parseNodeStatus(message, ID)).toEqual({ name: null });
  });

  test("ignores what is not a reply to this request", () => {
    const valid = reply([entry("PC", 0)]);
    const change = (offset: number, value: number) => {
      const copy = Buffer.from(valid);
      copy[offset] = value;
      return copy;
    };
    for (const message of [
      Buffer.alloc(0),
      Buffer.alloc(500, 0xff),
      nodeStatusRequest(ID),
      reply([entry("PC", 0)], Buffer.from([0, 0])),
      change(7, 0),
      change(47, 0x20),
    ]) {
      expect(parseNodeStatus(message, ID)).toBeNull();
    }
    // Cut anywhere, it is never misread and never throws.
    for (let length = 0; length < 57; length += 1) {
      expect(parseNodeStatus(valid.subarray(0, length), ID)).toBeNull();
    }
  });
});

describe("nodeStatus", () => {
  const sockets: Socket[] = [];
  const bound = async () => {
    const socket = createSocket("udp4");
    sockets.push(socket);
    socket.bind(0, "127.0.0.1");
    await once(socket, "listening");
    return socket;
  };
  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.close();
    }
  });

  test("waits for the machine it asked", async () => {
    const machine = await bound();
    const impostor = await bound();
    machine.on("message", (request, from) => {
      const id = request.subarray(0, 2);
      impostor.send(reply([entry("FAKE", 0)], id), from.port, from.address, () => {
        machine.send("garbage", from.port, from.address);
        machine.send(reply([entry("REAL", 0)], id), from.port, from.address);
      });
    });
    expect(await nodeStatus("127.0.0.1", machine.address().port)).toEqual({ name: "REAL" });
  });

  test("gives up without an answer", async () => {
    const machine = await bound();
    expect(await nodeStatus("127.0.0.1", machine.address().port)).toBeNull();
  });
});
