import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";

import { deviceInputSchema } from "../shared/devices.ts";
import type { SessionUser } from "../shared/session.ts";
import type { Db } from "./db/client.ts";
import { devices } from "./db/schema.ts";
import type { Monitor } from "./monitor.ts";
import type { Neighbours } from "./neighbours.ts";
import { sendMagicPacket } from "./network/magic-packet.ts";
import { toDevice } from "./status.ts";

const NOT_FOUND = { error: "This device no longer exists" };

const deviceInput = zValidator("json", deviceInputSchema, (result, c) => {
  if (!result.success) {
    return c.json({ error: result.error.issues[0]?.message ?? "Invalid device" }, 400);
  }
  return undefined;
});

/** `/api/*`, for a signed-in user. Every error is `{ error: string }`, ready to show. */
export const createApi = (db: Db, monitor: Monitor, neighbours: Neighbours) => {
  const list = () => db.select().from(devices).orderBy(asc(devices.createdAt)).all().map(toDevice);
  const find = (id: string) => db.select().from(devices).where(eq(devices.id, id)).get();
  // Nothing else writes between this and the insert or update: bun:sqlite is synchronous.
  const macTaken = (mac: string, id = "") => {
    const other = db
      .select({ name: devices.name })
      .from(devices)
      .where(and(eq(devices.mac, mac), ne(devices.id, id)))
      .get();
    return other && { error: `${other.name} already has the MAC address ${mac}` };
  };

  return new Hono<{ Variables: { user: SessionUser } }>()
    .get("/session", (c) => c.json({ user: c.get("user") }))
    .get("/neighbours", async (c) => c.json(await neighbours.list()))
    .post("/neighbours/scan", (c) => {
      neighbours.scan();
      return c.body(null, 204);
    })
    .get("/devices", (c) => c.json({ devices: list() }))
    .post("/devices", deviceInput, (c) => {
      const input = c.req.valid("json");
      const taken = macTaken(input.mac);
      if (taken) {
        return c.json(taken, 409);
      }
      const row = db
        .insert(devices)
        .values({ ...input, id: crypto.randomUUID(), createdAt: Date.now() })
        .returning()
        .get();
      return c.json(toDevice(row), 201);
    })
    .put("/devices/:id", deviceInput, (c) => {
      const input = c.req.valid("json");
      const device = find(c.req.param("id"));
      if (!device) {
        return c.json(NOT_FOUND, 404);
      }
      const taken = macTaken(input.mac, device.id);
      if (taken) {
        return c.json(taken, 409);
      }
      // Another MAC is another machine: what is known about the old one does not hold.
      const reset =
        input.mac === device.mac
          ? {}
          : { online: false, ip: null, lastSeenAt: null, wakeRequestedAt: null };
      const row = db
        .update(devices)
        .set({ ...input, ...reset })
        .where(eq(devices.id, device.id))
        .returning()
        .get();
      return c.json(toDevice(row));
    })
    .delete("/devices/:id", (c) => {
      const row = db
        .delete(devices)
        .where(eq(devices.id, c.req.param("id")))
        .returning()
        .get();
      return row ? c.body(null, 204) : c.json(NOT_FOUND, 404);
    })
    .post("/devices/:id/wake", async (c) => {
      const id = c.req.param("id");
      // "online" can be 30 seconds old, and a device that just went to sleep does need the packet.
      const known = find(id);
      if (known?.online) {
        await monitor.check(known);
      }
      const device = find(id);
      if (!device) {
        return c.json(NOT_FOUND, 404);
      }
      if (device.online) {
        return c.json(toDevice(device));
      }
      try {
        await sendMagicPacket(device);
      } catch (error) {
        console.error(`Waking ${device.name} failed:`, error);
        return c.json({ error: `Could not send the magic packet to ${device.address}` }, 502);
      }
      const row = db
        .update(devices)
        .set({ wakeRequestedAt: Date.now() })
        .where(eq(devices.id, id))
        .returning()
        .get();
      return row ? c.json(toDevice(row)) : c.json(NOT_FOUND, 404);
    });
};
