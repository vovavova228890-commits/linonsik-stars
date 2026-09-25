import { and, eq, sql } from "drizzle-orm";
import { db, botBonusWithdrawalsTable, botUsersTable } from "@workspace/db";

export type BonusWithdrawalAction = "approve" | "reject";

export type BonusWithdrawalResult =
  | { kind: "not_found" }
  | { kind: "already_processed" }
  | {
      kind: "paid" | "rejected" | "insufficient_balance";
      withdrawal: typeof botBonusWithdrawalsTable.$inferSelect;
      user: Pick<
        typeof botUsersTable.$inferSelect,
        "telegramId" | "username" | "firstName" | "lastName" | "balance"
      >;
    };
 };
export default function BonusWithdrawals() { return null; }
