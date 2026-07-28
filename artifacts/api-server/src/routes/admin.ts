import { Router } from "express";
import { db } from "@workspace/db";
import { botUsersTable, botOrdersTable } from "@workspace/db";
import { eq, desc, ilike, or, count, sum, sql } from "drizzle-orm";
import { getAllSettings, setSetting } from "../bot/settings";
import { logger } from "../lib/logger";

const router = Router();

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
        const msg =
          status === "confirmed"
            ? `✅ Ваше замовлення #${id} підтверджено!\n⭐ ${updated.stars} зірок буде нараховано найближчим часом.`
            : `❌ Ваше замовлення #${id} відхилено.\n\n${adminNote ? "Причина: " + adminNote : "Зверніться до підтримки."}`;
        await bot.sendMessage(user.telegramId, msg, { reply_markup: mainMenuKeyboard() });
      }
    } catch (e) {
      logger.warn({ e }, "Failed to notify user about order update");
    }
  }

  res.json({
    ...updated,
    amount: parseFloat(String(updated.amount)),
    createdAt: updated.createdAt.toISOString(),
  });
});

// GET /api/admin/users
router.get("/users", async (req, res): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const limit = Math.min(100, parseInt(String(req.query["limit"] ?? "20"), 10));
  const search = req.query["search"] as string | undefined;
  const offset = (page - 1) * limit;

  const allUsers = await db
    .select()
    .from(botUsersTable)
    .orderBy(desc(botUsersTable.createdAt));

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
  const { isBlocked, balanceDelta } = req.body as { isBlocked?: boolean; balanceDelta?: number };

  const existing = await db.select().from(botUsersTable).where(eq(botUsersTable.id, id)).limit(1);
  if (existing.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const updates: Partial<typeof botUsersTable.$inferInsert> = {};
  if (isBlocked !== undefined) updates.isBlocked = isBlocked;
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
