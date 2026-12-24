import { defineConfig } from "drizzle-kit";
import path from "path";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

const isSecondBot = process.env.BOT_INSTANCE === "second";

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  tablesFilter: isSecondBot ? ["bot2_*"] : ["!bot2_*"],
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
