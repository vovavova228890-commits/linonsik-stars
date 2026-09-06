import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { botTableName } from "./tableName";

export const botCustomButtonsTable = pgTable(botTableName("bot_custom_buttons"), {
  id: serial("id").primaryKey(),
  label: text("label").notNull(),
  response: text("response").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertBotCustomButtonSchema = createInsertSchema(botCustomButtonsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertBotCustomButton = z.infer<typeof insertBotCustomButtonSchema>;
export type BotCustomButton = typeof botCustomButtonsTable.$inferSelect;