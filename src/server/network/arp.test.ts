import { expect, test } from "vite-plus/test";

import { parseArp } from "./arp.ts";

test("parseArp keeps resolved entries only", () => {
  const table = `IP address       HW type     Flags       HW address            Mask     Device
192.0.2.10       0x1         0x2         aa:bb:cc:dd:ee:0f     *        eth0
192.0.2.11       0x1         0x0         00:00:00:00:00:00     *        eth0
192.0.2.12       0x1         0x6         aa:bb:cc:dd:ee:10     *        eth0
`;
  expect(parseArp(table)).toEqual([
    { ip: "192.0.2.10", mac: "AA:BB:CC:DD:EE:0F", device: "eth0" },
    { ip: "192.0.2.12", mac: "AA:BB:CC:DD:EE:10", device: "eth0" },
  ]);
});
