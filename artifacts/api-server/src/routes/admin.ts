import { Router } from "express";
import { db } from "@workspace/db";
import {
  botUsersTable,
  botOrdersTable,
  botCustomButtonsTable,
  botReviewsTable,
  botBonusWithdrawalsTable,
} from "@workspace/db";
import { and, eq, desc, ilike, or, count, sum, sql, asc } from "drizzle-orm";
import {
  CreateCustomButtonBody,
  UpdateCustomButtonParams,
  UpdateCustomButtonBody,
  DeleteCustomButtonParams,
  UpdateBonusWithdrawalBody,
} from "@workspace/api-zod";
import { getAllSettings, setSetting } from "../bot/settings";
import { logger } from "../lib/logger";
import { refreshCustomMenuButtons } from "../bot/customButtons";
import { verifyAdminAccessToken } from "../lib/adminAccess";
import { processBonusWithdrawal } from "../bot/bonusWithdrawals";

const router = Router();

router.use((req, res, next) => {
  if (process.env.NODE_ENV !== "production") {
    next();
    return;
  }
  const authorization = req.header("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!verifyAdminAccessToken(token)) {
    res.status(401).json({ error: "Admin access required" });
    return;
  }
  next();
});

// GET /api/admin/stats
router.get("/stats", async (req, res): Promise<void> => {
  const users = await db.select().from(botUsersTable);
  const orders = await db.select().from(botOrdersTable);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const totalRevenue = orders
    .filter((o) => o.status === "confirmed")
    .reduce((acc, o) => acc + parseFloat(String(o.amount)), 0);

  const todayOrders = orders.filter((o) => new Date(o.createdAt) >= today);
  const todayRevenue = todayOrders
    .filter((o) => o.status === "confirmed")
    .reduce((acc, o) => acc + parseFloat(String(o.amount)), 0);

  res.json({
    totalUsers: users.length,
    totalOrders: orders.length,
    pendingOrders: orders.filter((o) => o.status === "pending").length,
    confirmedOrders: orders.filter((o) => o.status === "confirmed").length,
    totalRevenue,
    todayOrders: todayOrders.length,
    todayRevenue,
    blockedUsers: users.filter((u) => u.isBlocked).length,
  });
});

// GET /api/admin/orders
router.get("/orders", async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const limit = Math.min(100, parseInt(String(req.query["limit"] ?? "20"), 10));
  const status = req.query["status"] as string | undefined;
  const offset = (page - 1) * limit;

  const allOrders = await db
    .select({
      id: botOrdersTable.id,
      userId: botOrdersTable.userId,
      telegramId: botUsersTable.telegramId,
      username: botUsersTable.username,
      firstName: botUsersTable.firstName,
      type: botOrdersTable.type,
      stars: botOrdersTable.stars,
      amount: botOrdersTable.amount,
      paymentMethod: botOrdersTable.paymentMethod,
      status: botOrdersTable.status,
      receiptFileId: botOrdersTable.receiptFileId,
      adminNote: botOrdersTable.adminNote,
      createdAt: botOrdersTable.createdAt,
    })
    .from(botOrdersTable)
    .leftJoin(botUsersTable, eq(botOrdersTable.userId, botUsersTable.id))
    .orderBy(desc(botOrdersTable.createdAt));

  const filtered = status ? allOrders.filter((o) => o.status === status) : allOrders;
  const paginated = filtered.slice(offset, offset + limit);

  res.json({
    orders: paginated.map((o) => ({
      ...o,
      amount: parseFloat(String(o.amount)),
      createdAt: o.createdAt.toISOString(),
    })),
    total: filtered.length,
    page,
    limit,
  });
});

// PATCH /api/admin/orders/:id
router.patch("/orders/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"];
  const id = parseInt(raw, 10);
  const { status, adminNote } = req.body as { status?: string; adminNote?: string };

  const existing = await db.select().from(botOrdersTable).where(eq(botOrdersTable.id, id)).limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const wasAlreadyConfirmed = existing[0].status === "confirmed";
  const updates: Partial<typeof botOrdersTable.$inferInsert> = {};
  if (status) updates.status = status;
  if (adminNote !== undefined) updates.adminNote = adminNote;

  const [updated] = await db.update(botOrdersTable).set(updates).where(eq(botOrdersTable.id, id)).returning();

  // Notify user via bot if status changed
  if (status && status !== existing[0].status) {
    try {
      const { bot } = await import("../bot/index");
      const { mainMenuKeyboard } = await import("../bot/keyboards");
      const [user] = await db.select().from(botUsersTable).where(eq(botUsersTable.id, updated.userId));
      if (user) {
        if (status === "confirmed" && !wasAlreadyConfirmed && Number(updated.bonusStarsUsed ?? 0) > 0) {
          const nextBalance = Math.max(0, Number(user.balance) - Number(updated.bonusStarsUsed));
          await db
            .update(botUsersTable)
            .set({ balance: String(nextBalance) })
            .where(eq(botUsersTable.id, user.id));
        }

        const msg =
          status === "confirmed"
            ? updated.type === "stars"
              ? `✅ Оплату замовлення #${id} підтверджено!\n⭐ ${updated.stars} зірок передано на автоматичне зарахування.`
              : `✅ Ваше замовлення #${id} підтверджено!`
            : `❌ Ваше замовлення #${id} відхилено.\n\n${adminNote ? "Причина: " + adminNote : "Зверніться до підтримки."}`;
        await bot.sendMessage(user.telegramId, msg, { reply_markup: mainMenuKeyboard() });
      }
    } catch (e) {
      logger.warn({ e }, "Failed to notify user about order update");
    }

    if (status === "confirmed" && updated.type === "stars") {
      const { dispatchStarsOrder } = await import("../bot/tonexpress");
      void dispatchStarsOrder(id);
    }
  }

  res.json({
    ...updated,
    amount: parseFloat(String(updated.amount)),
    createdAt: updated.createdAt.toISOString(),
  });
});


// GET /api/admin/bonus-withdrawals
router.get("/bonus-withdrawals", async (req, res): Promise<void> => {
  const rawPage = Number.parseInt(String(req.query["page"] ?? "1"), 10);
  const rawLimit = Number.parseInt(String(req.query["limit"] ?? "20"), 10);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Math.min(100, Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : 20);
  const rawStatus = req.query["status"];
  const validStatuses = ["pending", "paid", "rejected"];

  if (rawStatus !== undefined && (typeof rawStatus !== "string" || !validStatuses.includes(rawStatus))) {
    res.status(400).json({ error: "Invalid withdrawal status" });
    return;
  }

  const status = rawStatus as string | undefined;
  const where = status ? eq(botBonusWithdrawalsTable.status, status) : undefined;
  const offset = (page - 1) * limit;
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        id: botBonusWithdrawalsTable.id,
        userId: botBonusWithdrawalsTable.userId,
        telegramId: botUsersTable.telegramId,
        username: botUsersTable.username,
        firstName: botUsersTable.firstName,
        lastName: botUsersTable.lastName,
        stars: botBonusWithdrawalsTable.stars,
        status: botBonusWithdrawalsTable.status,
        createdAt: botBonusWithdrawalsTable.createdAt,
        processedAt: botBonusWithdrawalsTable.processedAt,
      })
      .from(botBonusWithdrawalsTable)
      .innerJoin(botUsersTable, eq(botBonusWithdrawalsTable.userId, botUsersTable.id))
      .where(where)
      .orderBy(desc(botBonusWithdrawalsTable.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(botBonusWithdrawalsTable)
      .where(where),
  ]);

  res.json({
    withdrawals: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      processedAt: row.processedAt?.toISOString() ?? null,
    })),
    total: Number(totalRow?.total ?? 0),
    page,
    limit,
  });
});

// PATCH /api/admin/bonus-withdrawals/:id
router.patch("/bonus-withdrawals/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"];
  const id = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid withdrawal ID" });
    return;
  }

  const parsedBody = UpdateBonusWithdrawalBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }

  const existing = await db
    .select({ id: botBonusWithdrawalsTable.id })
    .from(botBonusWithdrawalsTable)
    .where(eq(botBonusWithdrawalsTable.id, id))
    .limit(1);
  if (!existing.length) {
    res.status(404).json({ error: "Withdrawal request not found" });
    return;
  }

  const result = await processBonusWithdrawal(
    id,
    parsedBody.data.status === "paid" ? "approve" : "reject",
  );
  if (result.kind === "not_found") {
    res.status(404).json({ error: "Withdrawal request not found" });
    return;
  }
  if (result.kind === "already_processed") {
    res.status(409).json({ error: "Withdrawal request has already been processed" });
    return;
  }

  const userMessage =
    result.kind === "paid"
      ? `✅ Заявку на виведення #${id} підтверджено.\n⭐ Виведено: ${result.withdrawal.stars} Stars`
      : result.kind === "insufficient_balance"
        ? `❌ Заявку на виведення #${id} відхилено: недостатньо бонусних Stars. Бонуси залишилися на балансі.`
        : `❌ Заявку на виведення #${id} відхилено. Бонуси залишилися на балансі.`;

  try {
    const { bot } = await import("../bot/index");
    const { mainMenuKeyboard } = await import("../bot/keyboards");
    await bot.sendMessage(result.user.telegramId, userMessage, {
      reply_markup: mainMenuKeyboard(),
    });
  } catch (e) {
    req.log.warn({ e, withdrawalId: id }, "Failed to notify user about bonus withdrawal");
  }

  res.json({
    id: result.withdrawal.id,
    userId: result.withdrawal.userId,
    telegramId: result.user.telegramId,
    username: result.user.username,
    firstName: result.user.firstName,
    lastName: result.user.lastName,
    stars: result.withdrawal.stars,
    status: result.withdrawal.status,
    createdAt: result.withdrawal.createdAt.toISOString(),
    processedAt: result.withdrawal.processedAt?.toISOString() ?? null,
  });
});

// GET /api/admin/users
router.get("/users", async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const limit = Math.min(5000, parseInt(String(req.query["limit"] ?? "1000"), 10));
  const search = req.query["search"] as string | undefined;
  const offset = (page - 1) * limit;

  const allUsers = await db
    .select()
    .from(botUsersTable)
    .orderBy(desc(botUsersTable.createdAt));
  const allOrders = await db
    .select()
    .from(botOrdersTable)
    .orderBy(desc(botOrdersTable.createdAt));

  const activityByUser = new Map<number, {
    totalOrders: number;
    confirmedOrders: number;
    totalSpent: number;
    purchasedStars: number;
    lastActivityAt: Date | null;
  }>();
  for (const order of allOrders) {
    const current = activityByUser.get(order.userId) ?? {
      totalOrders: 0,
      confirmedOrders: 0,
      totalSpent: 0,
      purchasedStars: 0,
      lastActivityAt: null,
    };
    current.totalOrders += 1;
    if (!current.lastActivityAt || order.createdAt > current.lastActivityAt) {
      current.lastActivityAt = order.createdAt;
    }
    if (order.status === "confirmed") {
      current.confirmedOrders += 1;
      current.totalSpent += parseFloat(String(order.amount));
      if (order.type === "stars") current.purchasedStars += order.stars ?? 0;
    }
    activityByUser.set(order.userId, current);
  }

  const filtered = search
    ? allUsers.filter(
        (u) =>
          u.firstName.toLowerCase().includes(search.toLowerCase()) ||
          (u.username ?? "").toLowerCase().includes(search.toLowerCase()) ||
          u.telegramId.includes(search)
      )
    : allUsers;

  const paginated = filtered.slice(offset, offset + limit);

  res.json({
    users: paginated.map((u) => ({
      ...u,
      balance: parseFloat(String(u.balance)),
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      ...(activityByUser.get(u.id) ?? {
        totalOrders: 0,
        confirmedOrders: 0,
        totalSpent: 0,
        purchasedStars: 0,
        lastActivityAt: null,
      }),
      lastActivityAt: activityByUser.get(u.id)?.lastActivityAt?.toISOString() ?? null,
    })),
    total: filtered.length,
    page,
    limit,
  });
});

// PATCH /api/admin/users/:id
router.patch("/users/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"];
  const id = parseInt(raw, 10);
  const { isBlocked, balanceDelta, isLeaderboardHidden } = req.body as {
    isBlocked?: boolean;
    balanceDelta?: number;
    isLeaderboardHidden?: boolean;
  };

  const existing = await db.select().from(botUsersTable).where(eq(botUsersTable.id, id)).limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const updates: Partial<typeof botUsersTable.$inferInsert> = {};
  if (isBlocked !== undefined) updates.isBlocked = isBlocked;
  if (isLeaderboardHidden !== undefined) updates.isLeaderboardHidden = isLeaderboardHidden;
  if (balanceDelta !== undefined) {
    const newBalance = parseFloat(String(existing[0].balance)) + balanceDelta;
    updates.balance = String(Math.max(0, newBalance));
  }

  const [updated] = await db.update(botUsersTable).set(updates).where(eq(botUsersTable.id, id)).returning();

  res.json({
    ...updated,
    balance: parseFloat(String(updated.balance)),
    createdAt: updated.createdAt.toISOString(),
  });
});

// GET /api/admin/settings
router.get("/settings", async (req, res): Promise<void> => {
  const s = await getAllSettings();
  res.json({
    starsRate: parseFloat(s["starsRate"] ?? "0.58"),
    sellRate: parseFloat(s["sellRate"] ?? "0.45"),
    privatCard: s["privatCard"] ?? "",
    monoCard: s["monoCard"] ?? "",
    abankCard: s["abankCard"] ?? "",
    paymentRecipient: s["paymentRecipient"] ?? "",
    reviewLink: s["reviewLink"] ?? "",
    reviewChannelId: s["reviewChannelId"] ?? "",
    premiumPrice1: s["premiumPrice1"] ?? "0",
    premiumPrice3: s["premiumPrice3"] ?? "0",
    premiumPrice6: s["premiumPrice6"] ?? "0",
    premiumPrice12: s["premiumPrice12"] ?? "0",
  });
});

// PATCH /api/admin/settings
router.patch("/settings", async (req, res): Promise<void> => {
  const body = req.body as Record<string, string | number | null>;
  const allowed = [
    "starsRate", "sellRate", "privatCard", "monoCard", "abankCard", "paymentRecipient",
    "reviewLink", "reviewChannelId",
    "premiumPrice1", "premiumPrice3", "premiumPrice6", "premiumPrice12",
  ];
  for (const key of allowed) {
    if (body[key] != null) {
      // Auto-derive reviewLink from @username channel ID
      if (key === "reviewChannelId" && String(body[key]).startsWith("@")) {
        const username = String(body[key]).slice(1);
        await setSetting("reviewLink", `https://t.me/${username}`);
      }
      await setSetting(key, String(body[key]));
    }
  }
  const s = await getAllSettings();
  res.json({
    starsRate: parseFloat(s["starsRate"] ?? "0.58"),
    sellRate: parseFloat(s["sellRate"] ?? "0.45"),
    privatCard: s["privatCard"] ?? "",
    monoCard: s["monoCard"] ?? "",
    abankCard: s["abankCard"] ?? "",
    paymentRecipient: s["paymentRecipient"] ?? "",
    reviewLink: s["reviewLink"] ?? "",
    reviewChannelId: s["reviewChannelId"] ?? "",
    premiumPrice1: s["premiumPrice1"] ?? "0",
    premiumPrice3: s["premiumPrice3"] ?? "0",
    premiumPrice6: s["premiumPrice6"] ?? "0",
    premiumPrice12: s["premiumPrice12"] ?? "0",
  });
});

router.get("/custom-buttons", async (_req, res): Promise<void> => {
  const buttons = await db
    .select()
    .from(botCustomButtonsTable)
    .orderBy(asc(botCustomButtonsTable.sortOrder), asc(botCustomButtonsTable.id));
  res.json(buttons);
});

router.post("/custom-buttons", async (req, res): Promise<void> => {
  const parsed = CreateCustomButtonBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [button] = await db
    .insert(botCustomButtonsTable)
    .values({
      label: parsed.data.label.trim(),
      response: parsed.data.response,
      sortOrder: parsed.data.sortOrder ?? 0,
    })
    .returning();
  await refreshCustomMenuButtons();
  res.status(201).json(button);
});

router.patch("/custom-buttons/:id", async (req, res): Promise<void> => {
  const params = UpdateCustomButtonParams.safeParse(req.params);
  const parsed = UpdateCustomButtonBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid custom button data" });
    return;
  }
  const updates: Partial<typeof botCustomButtonsTable.$inferInsert> = {};
  if (parsed.data.label != null) updates.label = parsed.data.label.trim();
  if (parsed.data.response != null) updates.response = parsed.data.response;
  if (parsed.data.sortOrder != null) updates.sortOrder = parsed.data.sortOrder;
  const [button] = await db
    .update(botCustomButtonsTable)
    .set(updates)
    .where(eq(botCustomButtonsTable.id, params.data.id))
    .returning();
  if (!button) {
    res.status(404).json({ error: "Button not found" });
    return;
  }
  await refreshCustomMenuButtons();
  res.json(button);
});

router.delete("/custom-buttons/:id", async (req, res): Promise<void> => {
  const params = DeleteCustomButtonParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Invalid button id" });
    return;
  }
  const [button] = await db
    .delete(botCustomButtonsTable)
    .where(eq(botCustomButtonsTable.id, params.data.id))
    .returning();
  if (!button) {
    res.status(404).json({ error: "Button not found" });
    return;
  }
  await refreshCustomMenuButtons();
  res.sendStatus(204);
});

// POST /api/admin/broadcast
router.post("/broadcast", async (req, res): Promise<void> => {
  const { message } = req.body as { message: string };
  if (!message) {
    res.status(400).json({ error: "message is required" });
    return;
  }
  const users = await db.select().from(botUsersTable).where(eq(botUsersTable.isBlocked, false));
  let sent = 0;
  let failed = 0;
  try {
    const { bot } = await import("../bot/index");
    for (const user of users) {
      try {
        await bot.sendMessage(user.telegramId, message, { parse_mode: "HTML" });
        sent++;
      } catch {
        failed++;
      }
    }
  } catch (e) {
    logger.error({ e }, "Broadcast failed");
  }
  res.json({ sent, failed });
});

router.get("/reviews", async (_req, res): Promise<void> => {
  const reviews = await db
    .select({
      id: botReviewsTable.id,
      orderId: botReviewsTable.orderId,
      userId: botReviewsTable.userId,
      telegramId: botUsersTable.telegramId,
      username: botUsersTable.username,
      firstName: botUsersTable.firstName,
      rating: botReviewsTable.rating,
      comment: botReviewsTable.comment,
      photoFileId: botReviewsTable.photoFileId,
      status: botReviewsTable.status,
      bonusStars: botReviewsTable.bonusStars,
      createdAt: botReviewsTable.createdAt,
    })
    .from(botReviewsTable)
    .innerJoin(botUsersTable, eq(botReviewsTable.userId, botUsersTable.id))
    .orderBy(desc(botReviewsTable.createdAt));
  res.json(reviews.map((review) => ({ ...review, createdAt: review.createdAt.toISOString() })));
});

router.patch("/reviews/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"];
  const id = parseInt(raw, 10);
  const body = req.body as { comment?: string; action?: "approve" | "reject" };
  if (body.comment !== undefined) {
    const comment = body.comment.trim();
    if (!comment) {
      res.status(400).json({ ok: false, message: "Коментар не може бути порожнім." });
      return;
    }
    await db
      .update(botReviewsTable)
      .set({ comment })
      .where(and(eq(botReviewsTable.id, id), eq(botReviewsTable.status, "pending")));
  }
  if (body.action) {
    const { moderateReview } = await import("../bot/index");
    const result = await moderateReview(id, body.action);
    res.status(result.ok ? 200 : 400).json(result);
    return;
  }
  res.json({ ok: true, message: "Відгук оновлено." });
});

// GET /api/admin/receipt/:orderId
router.get("/receipt/:orderId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params["orderId"]) ? req.params["orderId"][0] : req.params["orderId"];
  const orderId = parseInt(raw, 10);
  const [order] = await db.select().from(botOrdersTable).where(eq(botOrdersTable.id, orderId)).limit(1);
  if (!order || !order.receiptFileId) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ fileId: order.receiptFileId, fileUrl: null });
});

export default router;
