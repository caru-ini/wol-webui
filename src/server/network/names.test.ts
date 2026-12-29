import { expect, test } from "vite-plus/test";

import { hostLabel } from "./dns.ts";
import { makerOf } from "./maker.ts";

test.each([
  ["nas", "nas"],
  ["nas.local", "nas"],
  ["my-pc.home.arpa", "my-pc"],
  ["", null],
  [undefined, null],
  [String.raw`na\007s.lan`, null],
  ["<b>.lan", null],
  [`${"a".repeat(64)}.lan`, null],
])("hostLabel of %j", (hostname, label) => {
  expect(hostLabel(hostname)).toBe(label);
});

test.each([
  ["00:1A:11:00:00:01", "Google, Inc."],
  // Locally administered, and a block whose owners are in the longer prefixes.
  ["02:1A:11:00:00:01", null],
  ["00:50:C2:FF:FF:FF", null],
])("makerOf %s", async (mac, maker) => {
  expect(await makerOf(mac)).toBe(maker);
});
