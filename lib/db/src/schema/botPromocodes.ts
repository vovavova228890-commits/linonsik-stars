import { integer, pgTable, serial, text, timestamp, boolean } from "drizzle-orm/pg-core";

// Таблица для хранения промокодов
export const botPromocodesTable = pgTable("bot_promocodes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // Например, 'SALE50'
  bonusStars: integer("bonus_stars").notNull(), // Сколько звезд начислит
  isActive: boolean("is_active").default(true).notNull(), // Действует ли сейчас
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Таблица историй, чтобы один пользователь не ввел один код дважды
export const botPromocodeUsagesTable = pgTable("bot_promocode_usages", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(), // ID пользователя из таблицы botUsers
  promocodeId: integer("promocode_id").notNull(), // ID промокода
  usedAt: timestamp("used_at").defaultNow().notNull(),
});
