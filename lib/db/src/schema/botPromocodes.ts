import { integer, pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { botTableName } from "./tableName";

// Таблица для хранения промокодов с ограничением по количеству
export const botPromocodesTable = pgTable(botTableName("bot_promocodes"), {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // Например, 'SALE50'
  bonusStars: integer("bonus_stars").notNull(), // Сколько звезд начислит
  maxUsages: integer("max_usages").notNull().default(0), // Максимальное количество активаций (0 - безлимит)
  isActive: boolean("is_active").default(true).notNull(), // Действует ли сейчас
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Таблица историй, чтобы один пользователь не ввел один код дважды
export const botPromocodeUsagesTable = pgTable(botTableName("bot_promocode_usages"), {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  promocodeId: integer("promocode_id").notNull(),
  usedAt: timestamp("used_at").defaultNow().notNull(),
});
