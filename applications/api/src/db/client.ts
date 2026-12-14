import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import { getDatabaseConfig } from "../config.js";
import * as schema from "./schema.js";

export const createPool = (): pg.Pool => {
  const config = getDatabaseConfig();

  return new pg.Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    max: 10
  });
};

export type Database = ReturnType<typeof createDatabase>;

export const createDatabase = (pool: pg.Pool) =>
  drizzle(pool, {
    schema
  });

