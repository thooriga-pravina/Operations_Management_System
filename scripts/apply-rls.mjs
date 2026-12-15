import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/index.js";

const prisma = new PrismaClient();

async function main() {
  const sqlPath = path.join(process.cwd(), "prisma", "supabase_rls_lockdown.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  const statements = sql
    .split(";")
    .map((s) => s.replace(/--.*$/gm, "").trim())
    .filter(Boolean);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }

  const tables = await prisma.$queryRawUnsafe(`
    SELECT tablename, rowsecurity
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);

  const missingRls = tables.filter((t) => !t.rowsecurity);
  console.log(`Checked ${tables.length} public tables for Supabase RLS:`);
  for (const row of tables) {
    console.log(`  - ${row.tablename}: rowsecurity=${row.rowsecurity}`);
  }

  if (missingRls.length > 0) {
    throw new Error(
      `Tables missing RLS: ${missingRls.map((t) => t.tablename).join(", ")}`
    );
  }
}

main()
  .catch((err) => {
    console.error("Failed to apply Supabase RLS lockdown:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
