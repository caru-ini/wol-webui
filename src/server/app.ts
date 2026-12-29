import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

import type { SessionUser } from "../shared/session.ts";
import { createApi } from "./api.ts";
import { createCookie } from "./auth/cookie.ts";
import { createAuthRoutes } from "./auth/routes.ts";
import { SESSION_SECONDS, findSession } from "./auth/sessions.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db/client.ts";
import type { Monitor } from "./monitor.ts";
import type { Neighbours } from "./neighbours.ts";
import { serveWeb } from "./static.ts";

type Dependencies = {
  config: Pick<Config, "origin" | "oidc">;
  db: Db;
  monitor: Monitor;
  neighbours: Neighbours;
  /** Null in development, where Vite serves the pages. */
  webRoot: string | null;
};

export const createApp = async ({ config, db, monitor, neighbours, webRoot }: Dependencies) => {
  const sessionCookie = createCookie("wol_session", SESSION_SECONDS, config.origin);

  const app = new Hono<{ Variables: { user: SessionUser } }>();
  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return c.json({ error: error.message }, error.status);
    }
    console.error(error);
    return c.json({ error: "Something went wrong on the server" }, 500);
  });

  // hono/csrf lets JSON bodies through and relies on the CORS preflight; this checks every mutation.
  app.use(async (c, next) => {
    const safe = c.req.method === "GET" || c.req.method === "HEAD";
    const sameOrigin =
      c.req.header("origin") === config.origin || c.req.header("sec-fetch-site") === "same-origin";
    if (!safe && !sameOrigin) {
      return c.json({ error: `Open this page at ${config.origin}` }, 403);
    }
    await next();
    return undefined;
  });

  app.use("/api/*", async (c, next) => {
    const token = sessionCookie.get(c);
    const user = token ? findSession(db, token) : null;
    if (!user) {
      return c.json({ error: "Sign in first" }, 401);
    }
    c.set("user", user);
    await next();
    c.header("cache-control", "no-store");
    return undefined;
  });

  const routes = app.route("/api", createApi(db, monitor, neighbours));
  app.route("/auth", createAuthRoutes(config, db, sessionCookie));
  if (webRoot) {
    app.on("GET", ["/api/*", "/auth/*"], (c) => c.notFound());
    app.get("*", await serveWeb(webRoot, config.oidc.issuer));
  }
  return routes;
};

/** The type the RPC client in src/web/lib/api.ts is built from. */
export type AppType = Awaited<ReturnType<typeof createApp>>;
