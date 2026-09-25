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

/**
 * Process a withdrawal exactly once across both the admin panel and Telegram
 * inline buttons. Balance is only deducted on approval and never below zero.
 */
export async function processBonusWithdrawal(
  withdrawalId: number,
  action: BonusWithdrawalAction,
): Promise<BonusWithdrawalResult> {
  return db.transaction(async (tx) => {
    const [withdrawal] = await tx
      .update(botBonusWithdrawalsTable)
      .set({
        status: action === "approve" ? "paid" : "rejected",
        processedAt: new Date(),
      })
      .where(
        and(
          eq(botBonusWithdrawalsTable.id, withdrawalId),
          eq(botBonusWithdrawalsTable.status, "pending"),
        ),
      )
      .returning();

    if (!withdrawal) {
      const [existing] = await tx
        .select({ id: botBonusWithdrawalsTable.id })
        .from(botBonusWithdrawalsTable)
        .where(eq(botBonusWithdrawalsTable.id, withdrawalId))
        .limit(1);
      return existing ? { kind: "already_processed" } : { kind: "not_found" };
    }

    const [user] = await tx
      .select({
        telegramId: botUsersTable.telegramId,
        username: botUsersTable.username,
        firstName: botUsersTable.firstName,
        lastName: botUsersTable.lastName,
        balance: botUsersTable.balance,
      })
      .from(botUsersTable)
      .where(eq(botUsersTable.id, withdrawal.userId))
      .limit(1);

    if (!user) {
      throw new Error(`User for bonus withdrawal ${withdrawalId} was not found`);
    }

    if (action === "reject") {
      return { kind: "rejected", withdrawal, user };
    }

    const [updatedUser] = await tx
      .update(botUsersTable)
      .set({ balance: sql`${botUsersTable.balance} - ${withdrawal.stars}` })
      .where(
        and(
          eq(botUsersTable.id, withdrawal.userId),
          sql`${botUsersTable.balance} >= ${withdrawal.stars}`,
        ),
      )
      .returning({ balance: botUsersTable.balance });

    if (!updatedUser) {
      const [rejected] = await tx
        .update(botBonusWithdrawalsTable)
        .set({ status: "rejected" })
        .where(eq(botBonusWithdrawalsTable.id, withdrawal.id))
        .returning();
      return {
        kind: "insufficient_balance",
        withdrawal: rejected ?? { ...withdrawal, status: "rejected" },
        user,
      };
    }

    return {
      kind: "paid",
      withdrawal,
      user: { ...user, balance: updatedUser.balance },
    };
  });
}