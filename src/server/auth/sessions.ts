import { createHash, randomBytes } from "node:crypto";

import { and, eq, gt, lte } from "drizzle-orm";

import type { SessionUser } from "../../shared/session.ts";
import type { Db } from "../db/client.ts";
import { sessions } from "../db/schema.ts";

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Stores a session and returns the token that goes in the cookie. */
export const createSession = (db: Db, user: SessionUser) => {
  const now = Date.now();
  db.delete(sessions).where(lte(sessions.expiresAt, now)).run();
  const token = randomBytes(32).toString("base64url");
  db.insert(sessions)
    .values({ ...user, tokenHash: hash(token), expiresAt: now + SESSION_SECONDS * 1000 })
    .run();
  return token;
};

export const findSession = (db: Db, token: string): SessionUser | null =>
  db
    .select({ name: sessions.name, picture: sessions.picture })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, Date.now())))
    .get() ?? null;

export const deleteSession = (db: Db, token: string) => {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hash(token)))
    .run();
};
