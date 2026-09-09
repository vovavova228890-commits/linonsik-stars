import { pgTable, serial, integer, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { botOrdersTable } from "./botOrders";
import { botUsersTable } from "./botUsers";
import { botIndexName, botTableName } from "./tableName";

export const botReviewsTable = pgTable(
  botTableName("bot_reviews"),
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => botOrdersTable.id),
    userId: integer("user_id").notNull().references(() => botUsersTable.id),
    rating: integer("rating").notNull(),
    comment: text("comment").notNull(),
    photoFileId: text("photo_file_id"),
    status: text("status").notNull().default("pending"),
    bonusStars: integer("bonus_stars").notNull().default(0),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderIdUnique: uniqueIndex(botIndexName("bot_reviews_order_id_unique")).on(table.orderId),
  }),
);

export const insertBotReviewSchema = createInsertSchema(botReviewsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertBotReview = z.infer<typeof insertBotReviewSchema>;
export type BotReview = typeof botReviewsTable.$inferSelect;