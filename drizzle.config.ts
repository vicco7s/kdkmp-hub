import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });

const unpooledUrl = process.env.DATABASE_URL_UNPOOLED?.trim();

if (!unpooledUrl) {
  throw new Error(
    "DATABASE_URL_UNPOOLED is required for Drizzle Kit migrations. Set it in .env.local or your environment.",
  );
}

let isPooled = false;
try {
  isPooled = new URL(unpooledUrl).hostname.includes("-pooler");
} catch {
  isPooled = unpooledUrl.includes("-pooler");
}

if (isPooled) {
  throw new Error(
    "DATABASE_URL_UNPOOLED must be a direct (non-pooled) Postgres URL without '-pooler'.",
  );
}

export default defineConfig({
  schema: "./db/schema.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: {
    url: unpooledUrl,
  },
});
