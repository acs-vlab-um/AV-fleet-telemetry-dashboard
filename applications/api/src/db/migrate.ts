import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPool } from "./client.js";

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";


const migrationsDirectory = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "migrations"
);

export const runMigrations = async (): Promise<void> => {
  const pool = createPool();
  const client = await pool.connect();

  try {
    const files = (await readdir(migrationsDirectory))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      await client.query("BEGIN");
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            id text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
          )
        `);

        const migration = await client.query(
          "SELECT id FROM schema_migrations WHERE id = $1",
          [file]
        );

        if (migration.rowCount === 0) {
          const sql = await readFile(path.join(migrationsDirectory, file), "utf8");
          await client.query(sql);
          await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
};

//if (import.meta.url === `file://${process.argv[1]}`) {
//  await runMigrations();
//}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runMigrations();
}