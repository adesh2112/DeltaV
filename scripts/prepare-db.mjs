import { execSync } from "child_process";

const dbUrl = process.env.DATABASE_URL || "";

if (!dbUrl.startsWith("postgres://") && !dbUrl.startsWith("postgresql://")) {
  throw new Error("[prepare-db] Production requires a PostgreSQL DATABASE_URL.");
}

console.log("[prepare-db] Preparing PostgreSQL database...");

execSync(
  "npx prisma db push --schema=prisma/schema.render.prisma --skip-generate",
  { stdio: "inherit" }
);

console.log("[prepare-db] PostgreSQL database is ready.");
