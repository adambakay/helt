import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

let pool: Pool | null = null;
let dbInstance: NodePgDatabase<typeof schema> | null = null;

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!isPostgresConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }
  if (!dbInstance) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
    });
    dbInstance = drizzle(pool, { schema });
  }
  return dbInstance;
}
