import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Times are epoch milliseconds, as the API returns them.
export const devices = sqliteTable("devices", {
  id: text().primaryKey(),
  name: text().notNull(),
  mac: text().notNull().unique(),
  address: text().notNull(),
  port: integer().notNull(),
  /** Whether the last check got an answer. */
  online: integer({ mode: "boolean" }).notNull().default(false),
  ip: text(),
  lastSeenAt: integer("last_seen_at"),
  wakeRequestedAt: integer("wake_requested_at"),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  /** SHA-256 of the cookie's token, so a copy of the database signs nobody in. */
  tokenHash: text("token_hash").primaryKey(),
  name: text().notNull(),
  picture: text(),
  expiresAt: integer("expires_at").notNull(),
});

export type DeviceRow = typeof devices.$inferSelect;
