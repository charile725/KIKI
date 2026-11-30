import pg from "pg";
import { readFile } from "node:fs/promises";

if (!process.env.DATABASE_URL || !process.env.SUPABASE_URL)
  throw new Error("Set DATABASE_URL in .env.supabase-admin and SUPABASE_URL in .env.");
const database = new URL(process.env.DATABASE_URL);
const project = new URL(process.env.SUPABASE_URL).hostname.split(".")[0];
if (decodeURIComponent(database.username) !== `postgres.${project}`)
  throw new Error("Database project does not match SUPABASE_URL; no changes made.");
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { ca: await readFile(new URL("../supabase/prod-supabase.cer", import.meta.url), "utf8"), rejectUnauthorized: true },
  connectionTimeoutMillis: 15000, query_timeout: 60000,
});
try {
  await client.connect();
  await client.query(await readFile(new URL("../supabase/migrations/202611290001_generation_jobs.sql", import.meta.url), "utf8"));
  await client.query(await readFile(new URL("../supabase/migrations/202611300001_fit_specs.sql", import.meta.url), "utf8"));
  await client.query(await readFile(new URL("../supabase/migrations/202611300002_fit_preference.sql", import.meta.url), "utf8"));
  console.log("Generation records, body measurements and garment fit specifications are ready. Existing user data preserved. No image API called.");
} finally { await client.end(); }
