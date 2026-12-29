import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";

import { embeddedDir } from "../embedded.ts";

/** Opens the database in `dataDir`, creating it and applying new migrations. */
export const openDatabase = (dataDir: string) => {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const migrationsFolder = embeddedDir("migrations", "../../migrations");
  if (!migrationsFolder) {
    throw new Error("Migrations not found");
  }
  const client = new Database(join(dataDir, "wol-webui.db"));
  client.run("PRAGMA journal_mode = WAL");
  const db = drizzle({ client });
  migrate(db, { migrationsFolder });
  return db;
};

export type Db = ReturnType<typeof openDatabase>;
