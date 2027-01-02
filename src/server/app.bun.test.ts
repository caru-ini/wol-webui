import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Device } from "../shared/devices.ts";
import { createApp } from "./app.ts";
import { signIn, startMockIssuer } from "./auth/mock-issuer.ts";
import { openDatabase } from "./db/client.ts";
import { devices, sessions } from "./db/schema.ts";
import { createMonitor } from "./monitor.ts";
import { createNeighbours } from "./neighbours.ts";
import { createSweeper } from "./network/sweep.ts";

const ORIGIN = "http://wol.test:3030";
const MAC = "AA:BB:CC:DD:EE:0F";

const dir = mkdtempSync(join(tmpdir(), "wol-app-"));
const webRoot = join(dir, "web");
mkdirSync(join(webRoot, "assets"), { recursive: true });
writeFileSync(join(webRoot, "index.html"), "<!doctype html><script>1</script>");
writeFileSync(join(webRoot, "assets/index.js"), "2");

const db = openDatabase(dir);
const issuer = await startMockIssuer();
const awake = new Set<string>();
const sweeper = createSweeper(() => Promise.resolve());
const nodeStatus = () => Promise.resolve(null);
const monitor = createMonitor(
  db,
  {
    findIps: () => Promise.resolve(["192.0.2.10"]),
    ping: (ip) => Promise.resolve(awake.has(ip)),
    nodeStatus,
  },
  sweeper,
);
const neighbours = createNeighbours(
  db,
  {
    readArp: () => Promise.resolve([{ ip: "192.0.2.10", mac: MAC, device: "eth0" }]),
    readGateways: () => Promise.resolve([]),
    networkInterfaces: () => ({}),
    nodeStatus,
    reverseName: () => Promise.resolve(null),
  },
  sweeper,
);
const app = await createApp({
  config: { origin: ORIGIN, oidc: issuer.oidc },
  db,
  monitor,
  neighbours,
  webRoot,
});
const secure = await createApp({
  config: { origin: "https://wol.test", oidc: issuer.oidc },
  db,
  monitor,
  neighbours,
  webRoot,
});

// The app logs failed sign-ins; the tests read the responses instead.
const log = spyOn(console, "error").mockImplementation(() => {});
let cookie = "";

beforeAll(async () => {
  ({ cookie } = await signIn(app.fetch, ORIGIN));
});
beforeEach(() => {
  db.delete(devices).run();
  awake.clear();
  issuer.faults.nonce = undefined;
  issuer.faults.signature = undefined;
});
afterAll(async () => {
  log.mockRestore();
  await issuer.stop();
  rmSync(dir, { recursive: true });
});

const call = async (method: string, path: string, body?: unknown, headers = {}) =>
  await app.request(`${ORIGIN}${path}`, {
    method,
    headers: {
      cookie,
      origin: ORIGIN,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const add = async (body = {}) => {
  const response = await call("POST", "/api/devices", { name: "NAS", mac: MAC, ...body });
  return (await response.json()) as Device;
};

const checkNow = async () => {
  await Promise.all(db.select().from(devices).all().map(monitor.check));
};

describe("signing in", () => {
  test("goes to `next` with a session of 30 days", async () => {
    const { login, callback } = await signIn(app.fetch, ORIGIN, { next: "/devices?q=1" });
    const asked = new URL(login.headers.get("location") ?? "").searchParams;
    expect(asked.get("redirect_uri")).toBe(`${ORIGIN}/auth/callback`);
    expect(asked.get("code_challenge_method")).toBe("S256");
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe(`${ORIGIN}/devices?q=1`);
    const session = callback.headers
      .getSetCookie()
      .find((value) => value.startsWith("wol_session"));
    expect(session).toContain("HttpOnly");
    expect(session).toContain("SameSite=Lax");
    expect(session).toContain("Max-Age=2592000");
    expect(session).not.toContain("Secure");

    const response = await call("GET", "/api/session");
    expect(await response.json()).toEqual({
      user: { name: "Rin", picture: `${issuer.issuer}/rin.png` },
    });
  });

  test("marks the cookies Secure and __Host- over https", async () => {
    const { callback } = await signIn(secure.fetch, "https://wol.test");
    const session = callback.headers.getSetCookie().find((value) => value.includes("wol_session"));
    expect(session).toStartWith("__Host-wol_session=");
    expect(session).toContain("Secure");
  });

  test("keeps only the hash of the token", () => {
    const token = cookie.split("=")[1] ?? "";
    const stored = db.select().from(sessions).all();
    expect(stored.every(({ tokenHash }) => tokenHash !== token && tokenHash.length === 64)).toBe(
      true,
    );
  });

  test("does not leave this origin", async () => {
    const { callback } = await signIn(app.fetch, ORIGIN, { next: "//evil.example/" });
    expect(callback.headers.get("location")).toBe(`${ORIGIN}/`);
  });

  test.each([
    ["another state", (back: URL) => back.searchParams.set("state", "x"), {}, "failed"],
    ["another nonce", undefined, { nonce: "x" }, "failed"],
    ["a signature from another key", undefined, { signature: true }, "failed"],
    [
      "a refusal by the provider",
      (back: URL) => {
        back.searchParams.delete("code");
        back.searchParams.set("error", "access_denied");
      },
      {},
      "denied",
    ],
  ])("stops at %s", async (_name, tamper, faults, error) => {
    Object.assign(issuer.faults, faults);
    const result = await signIn(app.fetch, ORIGIN, { tamper });
    expect(result.callback.headers.get("location")).toBe(`/signin?error=${error}`);
    expect(result.cookie).toBe("");
  });

  test("needs the cookie from the start of the sign-in", async () => {
    const response = await app.request(`${ORIGIN}/auth/callback?code=x&state=y`);
    expect(response.headers.get("location")).toBe("/signin?error=expired");
  });

  test("works once an unreachable provider is back", async () => {
    const first = await startMockIssuer();
    await first.stop();
    const late = await createApp({
      config: { origin: ORIGIN, oidc: first.oidc },
      db,
      monitor,
      neighbours,
      webRoot,
    });
    const response = await late.request(`${ORIGIN}/auth/login`);
    expect(response.headers.get("location")).toBe("/signin?error=unreachable");
    const again = await startMockIssuer(Number(new URL(first.issuer).port));
    expect((await signIn(late.fetch, ORIGIN)).cookie).toStartWith("wol_session=");
    await again.stop();
  });

  test("ends with signing out", async () => {
    const other = await signIn(app.fetch, ORIGIN);
    const headers = { cookie: other.cookie };
    expect((await call("GET", "/api/session", undefined, headers)).status).toBe(200);
    const left = await call("POST", "/auth/logout", undefined, headers);
    expect(left.status).toBe(303);
    expect(left.headers.get("location")).toBe("/signin");
    expect((await call("GET", "/api/session", undefined, headers)).status).toBe(401);
  });
});

describe("protection", () => {
  test.each([
    ["GET", "/api/session"],
    ["GET", "/api/devices"],
    ["GET", "/api/neighbours"],
    ["POST", "/api/neighbours/scan"],
    ["GET", "/api/nothing"],
  ])("%s %s needs a session", async (method, path) => {
    const response = await call(method, path, undefined, { cookie: "wol_session=x" });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in first" });
  });

  test("an expired session is over", async () => {
    const { cookie: old } = await signIn(app.fetch, ORIGIN);
    db.update(sessions)
      .set({ expiresAt: Date.now() - 1 })
      .run();
    expect((await call("GET", "/api/session", undefined, { cookie: old })).status).toBe(401);
    ({ cookie } = await signIn(app.fetch, ORIGIN));
  });

  test.each([
    ["another origin", { origin: "http://wol.test:8080" }],
    ["another site", { origin: "null", "sec-fetch-site": "cross-site" }],
    ["no origin", { origin: "" }],
  ])("refuses changes from %s", async (_name, headers) => {
    const { id } = await add();
    for (const [method, path] of [
      ["POST", `/api/devices/${id}/wake`],
      ["DELETE", `/api/devices/${id}`],
      ["POST", "/auth/logout"],
    ] as const) {
      expect((await call(method, path, undefined, headers)).status).toBe(403);
    }
    const body = { name: "PC", mac: "02:00:00:00:00:01" };
    expect((await call("POST", "/api/devices", body, headers)).status).toBe(403);
  });
});

describe("devices", () => {
  test("are created, listed, changed, and deleted", async () => {
    const created = await call("POST", "/api/devices", { name: "NAS", mac: "aa-bb-cc-dd-ee-0f" });
    expect(created.status).toBe(201);
    const device = (await created.json()) as Device;
    expect(device).toEqual({
      id: expect.any(String),
      name: "NAS",
      mac: MAC,
      address: "255.255.255.255",
      port: 9,
      status: "offline",
      ip: null,
      lastSeenAt: null,
      wakeRequestedAt: null,
    });
    const path = `/api/devices/${device.id}`;
    const changed = await call("PUT", path, {
      name: "Disk",
      mac: MAC,
      address: "192.0.2.255",
      port: 7,
    });
    expect(await changed.json()).toEqual({
      ...device,
      name: "Disk",
      address: "192.0.2.255",
      port: 7,
    });
    const listed = await call("GET", "/api/devices");
    expect(await listed.json()).toMatchObject({ devices: [{ name: "Disk" }] });
    expect((await call("DELETE", path)).status).toBe(204);
    for (const [method, target, body] of [
      ["DELETE", path, undefined],
      ["PUT", path, { name: "Disk", mac: MAC }],
      ["POST", `${path}/wake`, undefined],
    ] as const) {
      expect((await call(method, target, body)).status).toBe(404);
    }
  });

  test("have a MAC address of their own", async () => {
    await add();
    const { id } = await add({ name: "PC", mac: "02:00:00:00:00:01" });
    const body = { name: "PC", mac: "aabbccddee0f" };
    for (const response of [
      await call("POST", "/api/devices", body),
      await call("PUT", `/api/devices/${id}`, body),
    ]) {
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: `NAS already has the MAC address ${MAC}` });
    }
  });

  test("are refused with a reason when invalid", async () => {
    const response = await call("POST", "/api/devices", { name: "NAS", mac: "x" });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Enter a MAC address like AA:BB:CC:DD:EE:FF",
    });
    const malformed = await app.request(`${ORIGIN}/api/devices`, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: "{",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: expect.any(String) });
  });

  test("forget what was known about another MAC address", async () => {
    const { id } = await add();
    awake.add("192.0.2.10");
    await checkNow();
    expect(await (await call("GET", "/api/devices")).json()).toMatchObject({
      devices: [{ status: "online", ip: "192.0.2.10", lastSeenAt: expect.any(Number) }],
    });
    const changed = await call("PUT", `/api/devices/${id}`, { name: "NAS", mac: "020000000001" });
    expect(await changed.json()).toMatchObject({ status: "offline", ip: null, lastSeenAt: null });
  });

  test("get the packet when woken, unless they are online", async () => {
    const receiver = createSocket("udp4");
    receiver.bind(0, "127.0.0.1");
    await once(receiver, "listening");
    let packets = 0;
    receiver.on("message", () => {
      packets += 1;
    });
    const { id } = await add({ address: "127.0.0.1", port: receiver.address().port });
    const wake = `/api/devices/${id}/wake`;

    awake.add("192.0.2.10");
    await checkNow();
    expect(await (await call("POST", wake)).json()).toMatchObject({ status: "online" });
    await Bun.sleep(50);
    expect(packets).toBe(0);

    // It went to sleep since the last check.
    awake.clear();
    expect(await (await call("POST", wake)).json()).toMatchObject({
      status: "waking",
      wakeRequestedAt: expect.any(Number),
    });
    await Bun.sleep(50);
    expect(packets).toBe(3);
    receiver.close();
  });
});

describe("neighbours", () => {
  test("are listed until they are saved", async () => {
    const response = await call("GET", "/api/neighbours");
    expect(await response.json()).toEqual({
      neighbours: [{ ip: "192.0.2.10", mac: MAC, name: null, maker: null }],
      looking: true,
    });
    await add();
    expect(await (await call("GET", "/api/neighbours")).json()).toMatchObject({ neighbours: [] });
  });
});

describe("pages", () => {
  test("are public, and unknown paths belong to the client-side router", async () => {
    for (const path of ["/", "/signin"]) {
      const response = await app.request(`${ORIGIN}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("content-security-policy")).toContain(
        `script-src 'self' 'sha256-${new Bun.CryptoHasher("sha256").update("1").digest("base64")}'`,
      );
    }
  });

  test("have cacheable assets and nothing outside the web root", async () => {
    const asset = await app.request(`${ORIGIN}/assets/index.js`);
    expect(asset.headers.get("cache-control")).toContain("immutable");
    for (const path of [
      "/assets/none.js",
      "/..%2fwol-webui.db",
      "/%2e%2e/wol-webui.db",
      "/auth/x",
    ]) {
      expect((await app.request(`${ORIGIN}${path}`)).status).toBe(404);
    }
  });
});
