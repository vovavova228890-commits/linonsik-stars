import { pgTable, text, serial, timestamp, integer, numeric } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { botUsersTable } from "./botUsers";
import { botTableName } from "./tableName";

export const botOrdersTable = pgTable(botTableName("bot_orders"), {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => botUsersTable.id),
  type: text("type").notNull(), // 'stars' | 'premium' | 'sell_stars'
  stars: integer("stars"),
  bonusStarsUsed: integer("bonus_stars_used").notNull().default(0),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  paymentMethod: text("payment_method").notNull(), // 'privat' | 'mono'
  status: text("status").notNull().default("pending"), // 'pending' | 'confirmed' | 'rejected'
  receiptFileId: text("receipt_file_id"),
  adminNote: text("admin_note"),
  forUsername: text("for_username"), // when buying for a friend
  tonexpressOrderId: integer("tonexpress_order_id"),
  tonexpressExtId: text("tonexpress_ext_id").unique(),
  tonexpressStatus: text("tonexpress_status"), // 'submitting' | 'queued' | 'processing' | 'done' | 'failed' | 'review'
  tonexpressError: text("tonexpress_error"),
   monoTxId: text("mono_tx_id").unique(), 
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertBotOrderSchema = createInsertSchema(botOrdersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertBotOrder = z.infer<typeof insertBotOrderSchema>;
export type BotOrder = typeof botOrdersTable.$inferSelect;
