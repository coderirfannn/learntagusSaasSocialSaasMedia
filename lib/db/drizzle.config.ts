import { defineConfig } from "drizzle-kit";
import path from "path";

const connectionString =
  process.env["SUPABASE_POSTGRES_URI"] ||
  process.env["SUPABASE_DB_URL"] ||
  process.env["DATABASE_URL"];

if (!connectionString) {
  throw new Error(
    "SUPABASE_POSTGRES_URI (or SUPABASE_DB_URL / DATABASE_URL) must be set for drizzle-kit.",
  );
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  dbCredentials: {
    url: connectionString,
  },
});
