import { expect, test } from "vite-plus/test";

import { parseGateways } from "./gateway.ts";

test("parseGateways takes default routes, the lowest metric first", () => {
  const table = `Iface	Destination	Gateway 	Flags	RefCnt	Use	Metric	Mask		MTU	Window	IRTT
wlan0	00000000	010200C0	0003	0	0	600	00000000	0	0	0
eth0	00000000	FE0200C0	0003	0	0	100	00000000	0	0	0
eth0	000200C0	00000000	0001	0	0	100	00FFFFFF	0	0	0
eth0	006433C6	FD0200C0	0003	0	0	100	00FFFFFF	0	0	0
tun0	00000000	00000000	0001	0	0	50	00000000	0	0	0
`;
  expect(parseGateways(table)).toEqual(["192.0.2.254", "192.0.2.1"]);
});
