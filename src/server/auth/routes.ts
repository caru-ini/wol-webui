import { type Context, Hono } from "hono";
import { AuthorizationResponseError } from "openid-client";
import { z } from "zod";

import type { SignInError } from "../../shared/session.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import { type Cookie, createCookie } from "./cookie.ts";
import { resolveNext } from "./next.ts";
import { createOidc } from "./oidc.ts";
import { createSession, deleteSession } from "./sessions.ts";

const LOGIN_SECONDS = 10 * 60;

const loginSchema = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  next: z.string(),
});

// openid-client puts the reason in `cause`: a provider's error, or the claim that did not match.
const logFailure = (error: unknown) => {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  console.error(
    `Signing in failed: ${error instanceof Error ? error.message : String(error)}${cause && ` (${cause})`}`,
  );
};

const fail = (c: Context, error: SignInError) => c.redirect(`/signin?error=${error}`);

/** `/auth/*`: sign-in with the provider, and sign-out. */
export const createAuthRoutes = (
  config: Pick<Config, "origin" | "oidc">,
  db: Db,
  sessionCookie: Cookie,
) => {
  const oidc = createOidc(config);
  // The server starts without the provider; the first login asks again.
  oidc.discover().catch((error: unknown) => {
    console.error(
      `Cannot reach the OIDC issuer yet: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  const loginCookie = createCookie("wol_login", LOGIN_SECONDS, config.origin);

  return new Hono()
    .get("/login", async (c) => {
      try {
        const { url, checks } = await oidc.start();
        const next = resolveNext(c.req.query("next"), config.origin);
        loginCookie.set(c, new URLSearchParams({ ...checks, next }).toString());
        return c.redirect(url.href);
      } catch (error) {
        logFailure(error);
        return fail(c, "unreachable");
      }
    })
    .get("/callback", async (c) => {
      const login = loginSchema.safeParse(
        Object.fromEntries(new URLSearchParams(loginCookie.get(c))),
      );
      loginCookie.clear(c);
      if (!login.success) {
        return fail(c, "expired");
      }
      try {
        const user = await oidc.finish(new URL(c.req.url).search, login.data);
        sessionCookie.set(c, createSession(db, user));
        return c.redirect(resolveNext(login.data.next, config.origin));
      } catch (error) {
        logFailure(error);
        const denied =
          error instanceof AuthorizationResponseError && error.error === "access_denied";
        return fail(c, denied ? "denied" : "failed");
      }
    })
    .post("/logout", (c) => {
      const token = sessionCookie.get(c);
      if (token) {
        deleteSession(db, token);
      }
      sessionCookie.clear(c);
      // Not "/", which sends a visitor on to the provider, whose own session would sign them back in.
      return c.redirect("/signin", 303);
    });
};
