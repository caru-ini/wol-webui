import { type Socket, createSocket } from "node:dgram";
import { once } from "node:events";

/** Runs `use` with a UDP socket that may broadcast, then closes it. */
export const withUdpSocket = async <T>(use: (socket: Socket) => Promise<T>) => {
  const socket = createSocket("udp4");
  // Without a listener, an error on the socket would end the process; send() reports its own.
  socket.on("error", () => {});
  try {
    socket.bind(0);
    await once(socket, "listening");
    socket.setBroadcast(true);
    return await use(socket);
  } finally {
    socket.close();
  }
};

const sendOnce = (socket: Socket, message: Uint8Array, port: number, address: string) =>
  new Promise<void>((resolve, reject) => {
    socket.send(message, port, address, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

/** Bun fails a send with the ICMP error an earlier datagram got back, so a failure is tried again. */
export const send: typeof sendOnce = (...datagram) =>
  sendOnce(...datagram).catch(() => sendOnce(...datagram));
