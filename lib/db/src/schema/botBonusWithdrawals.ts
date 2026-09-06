import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { botUsersTable } from "./botUsers";
import { botTableName } from "./tableName";

export const botBonusWithdrawalsTable = pgTable(botTableName("bot_bonus_withdrawals"), {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => botUsersTable.id),
  stars: integer("stars").notNull(),
  status: text("status").notNull().default("pending"), // pending | paid | rejected
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});

export const insertBotBonusWithdrawalSchema = createInsertSchema(botBonusWithdrawalsTable).omit({
  id: true,
  createdAt: true,
  processedAt: true,
});
export type InsertBotBonusWithdrawal = z.infer<typeof insertBotBonusWithdrawalSchema>;
export type BotBonusWithdrawal = typeof botBonusWithdrawalsTable.$inferSelect;