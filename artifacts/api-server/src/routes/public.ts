import { Router } from "express";
import { db, botOrdersTable, botUsersTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { getAllSettings } from "../bot/settings";

const router = Router();

router.get("/catalog", async (_req, res): Promise<void> => {
  const [settings, users, orders] = await Promise.all([
    getAllSettings(),
    db.select().from(botUsersTable).orderBy(desc(botUsersTable.createdAt)),
    db.select().from(botOrdersTable).orderBy(desc(botOrdersTable.createdAt)),
  ]);

  const confirmedOrders = orders.filter((order) => order.status === "confirmed");
  const leaderboard = users
    .filter((user) => !user.isLeaderboardHidden)
    .map((user) => {
      const purchases = confirmedOrders.filter((order) => order.userId === user.id);
      const spent = purchases.reduce((sum, order) => sum + parseFloat(String(order.amount)), 0);
      const stars = purchases.reduce((sum, order) => sum + (order.type === "stars" ? order.stars ?? 0 : 0), 0);
      return {
        id: user.id,
        name: [user.firstName, user.lastName].filter(Boolean).join(" "),
        username: user.username,
        purchases: purchases.length,
        spent,
        stars,
      };
    })
    .filter((user) => user.purchases > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 10);

  res.json({
    starsRate: parseFloat(settings["starsRate"] ?? "0.58"),
    sellRate: parseFloat(settings["sellRate"] ?? "0.45"),
    premium: [
      { months: 1, price: settings["premiumPrice1"] ?? "0" },
      { months: 3, price: settings["premiumPrice3"] ?? "0" },
      { months: 6, price: settings["premiumPrice6"] ?? "0" },
      { months: 12, price: settings["premiumPrice12"] ?? "0" },
    ],
    leaderboard,
    totalCustomers: users.length,
    totalConfirmedOrders: confirmedOrders.length,
    totalStars: leaderboard.reduce((sum, user) => sum + user.stars, 0),
  });
});

export default router;