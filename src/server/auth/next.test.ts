import { expect, test } from "vite-plus/test";

import { resolveNext } from "./next.ts";

const ORIGIN = "https://wol.example.com";

test.each([
  [undefined, "/"],
  ["/devices?q=nas#top", "/devices?q=nas#top"],
  [`${ORIGIN}/devices`, "/devices"],
  ["https://evil.example/", "/"],
  ["//evil.example/", "/"],
  [String.raw`/\evil.example/`, "/"],
  ["javascript:alert(1)", "/"],
  // Its path alone would be a protocol-relative address.
  ["/..//evil.example/", "//evil.example/"],
])("%s goes to %s on this origin", (next, path) => {
  expect(resolveNext(next, ORIGIN)).toBe(`${ORIGIN}${path}`);
});
