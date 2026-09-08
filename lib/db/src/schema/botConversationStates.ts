import { bigint, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { botTableName } from "./tableName";

export const botConversationStatesTable = pgTable(botTableName("bot_conversation_states"), {
  telegramId: bigint("telegram_id", { mode: "number" }).primaryKey(),
  step: text("step").notNull().default("idle"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});