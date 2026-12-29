import { expect, test } from "bun:test";
import { createSocket } from "node:dgram";
import { once } from "node:events";

import { send, withUdpSocket } from "./udp.ts";

test("a refused datagram does not cost the next one", async () => {
  const receiver = createSocket("udp4");
  receiver.bind(0, "127.0.0.1");
  await once(receiver, "listening");
  const closed = createSocket("udp4");
  closed.bind(0, "127.0.0.1");
  await once(closed, "listening");
  const refused = closed.address().port;
  closed.close();
  await once(closed, "close");

  const received = once(receiver, "message");
  await withUdpSocket(async (socket) => {
    await send(socket, Buffer.from("lost"), refused, "127.0.0.1");
    await send(socket, Buffer.from("kept"), receiver.address().port, "127.0.0.1");
  });
  const [message] = await received;
  expect(String(message)).toBe("kept");
  receiver.close();
});
