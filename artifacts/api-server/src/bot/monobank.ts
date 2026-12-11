import { db, botOrdersTable, botUsersTable } from "@workspace/db";
import { and, asc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { getSetting } from "./settings";
import { dispatchStarsOrder } from "./tonexpress";

const MONOBANK_API_BASE = "https://api.monobank.ua";
const MONOBANK_TOKEN = (process.env.MONOBANK_TOKEN ?? "").trim();
const MONOBANK_ACCOUNT_ID = (process.env.MONOBANK_ACCOUNT_ID ?? "").trim();
const POLL_INTERVAL_MS = 65_000;
const ORDER_MATCH_WINDOW_MS = 40 * 60 * 1000;
const AUTO_CANCEL_MS = 10 * 60 * 1000;

interface MonoStatementItem {
  id: string;
  time: number;
  description: string;
  amount: number;
  operationAmount: number;
  currencyCode: number;
}

interface MonoAccount {
  id: string;
  currencyCode: number;
  type: string;
}

interface MonoClientInfo {
  accounts?: MonoAccount[];
}

async function notifyAdmins(text: string) {
  try {
    const { bot } = await import("./index");
    const adminEnvName = process.env.BOT_INSTANCE === "second" ? "ADMIN_IDS_SECOND" : "ADMIN_IDS";
    const adminIds = (process.env[adminEnvName] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const adminId of adminIds) {
      try {
        await bot.sendMessage(adminId, text, { parse_mode: "HTML" });
      } catch (e) {
        logger.warn({ e, adminId }, "Failed to send Monobank admin alert");
      }
    }
  } catch (e) {
    logger.error({ e }, "Failed to load bot for Monobank alert");
  }
}

async function ensureMonoColumn() {
  const tableName = process.env.BOT_INSTANCE === "second" ? "second_bot_orders" : "bot_orders";
  try {
    await db.execute(
      sql.raw(`ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS mono_tx_id TEXT UNIQUE;`),
    );
    logger.info({ tableName }, "Monobank database column verified");
  } catch (e) {
    logger.error({ e, tableName }, "Failed to ensure mono_tx_id column");
  }
}

let cachedUahAccountIds: string[] | null = null;
let lastApiCallAt = 0;
const warnedDuplicateAmounts = new Set<string>();
async function getMonobankUahAccountIds(): Promise<string[]> {
  if (MONOBANK_ACCOUNT_ID) return [MONOBANK_ACCOUNT_ID];
  if (cachedUahAccountIds && cachedUahAccountIds.length > 0) return cachedUahAccountIds;

  try {
    const res = await fetch(`${MONOBANK_API_BASE}/personal/client-info`, {
      headers: { "X-Token": MONOBANK_TOKEN },
    });
    if (res.ok) {
      const info = (await res.json()) as MonoClientInfo;
      const uahAccounts = (info.accounts ?? [])
        .filter((a) => a.currencyCode === 980)
        .map((a) => a.id);
      if (uahAccounts.length > 0) {
        cachedUahAccountIds = uahAccounts;
        logger.info({ count: uahAccounts.length }, "Loaded Monobank UAH accounts");
        return uahAccounts;
      }
    } else {
      logger.warn({ status: res.status }, "Failed to fetch Monobank client-info, falling back to account 0");
    }
  } catch (e) {
    logger.warn({ e }, "Error fetching Monobank client-info");
  }
  return ["0"];
}
async function cancelExpiredMonoOrders() {
  const cutoffDate = new Date(Date.now() - AUTO_CANCEL_MS);
  const cancelled = await db
    .update(botOrdersTable)
    .set({
      status: "rejected",
      adminNote: "Автоскасування: не сплачено за 10 хв",
    })
    .where(
      and(
        eq(botOrdersTable.paymentMethod, "mono"),
        eq(botOrdersTable.status, "pending"),
        isNull(botOrdersTable.monoTxId),
        isNull(botOrdersTable.receiptFileId),
        lt(botOrdersTable.createdAt, cutoffDate),
      ),
    )
    .returning({ id: botOrdersTable.id });

  if (cancelled.length > 0) {
    logger.info({ ids: cancelled.map((o) => o.id) }, "Auto-cancelled expired mono orders");
  }
}

export async function checkMonobankPayments(manualTrigger = false): Promise<{
  checked: boolean;
  confirmedOrderIds: number[];
  rateLimited?: boolean;
}> {
  if (!MONOBANK_TOKEN) return { checked: false, confirmedOrderIds: [] };

  const isEnabled = (await getSetting("monoAutoCheck")) === "1";
  if (!isEnabled) return { checked: false, confirmedOrderIds: [] };
  await cancelExpiredMonoOrders();

  const cutoffDate = new Date(Date.now() - ORDER_MATCH_WINDOW_MS);
  const pendingMonoOrders = await db
    .select()
    .from(botOrdersTable)
    .where(
      and(
        eq(botOrdersTable.paymentMethod, "mono"),
        eq(botOrdersTable.status, "pending"),
        isNull(botOrdersTable.monoTxId),
        gte(botOrdersTable.createdAt, cutoffDate),
      ),
    )
    .orderBy(asc(botOrdersTable.createdAt));

  if (pendingMonoOrders.length === 0) {
    return { checked: true, confirmedOrderIds: [] };
  }

  // Respect Monobank 60s rate limit
  if (Date.now() - lastApiCallAt < 61_000) {
    return { checked: false, confirmedOrderIds: [], rateLimited: manualTrigger };
  }
  lastApiCallAt = Date.now();

  const accountIds = await getMonobankUahAccountIds();
  const fromSec = Math.floor((Date.now() - ORDER_MATCH_WINDOW_MS) / 1000);
  const toSec = Math.floor(Date.now() / 1000);

  const incomingUah: MonoStatementItem[] = [];
  for (let i = 0; i < accountIds.length; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 61_000));
      lastApiCallAt = Date.now();
    }
    const accId = accountIds[i];
    const response = await fetch(
      `${MONOBANK_API_BASE}/personal/statement/${encodeURIComponent(accId)}/${fromSec}/${toSec}`,
      { headers: { "X-Token": MONOBANK_TOKEN } },
    );

    if (response.status === 429) {
      logger.warn({ accId }, "Monobank API rate limit (429)");
      return { checked: false, confirmedOrderIds: [], rateLimited: true };
    }

    if (!response.ok) {
      const errText = await response.text();
      logger.error({ status: response.status, accId, body: errText.slice(0, 200) }, "Monobank API error");
      continue;
    }

    const statements = (await response.json()) as MonoStatementItem[];
    for (const s of statements) {
      if (s.amount > 0 && s.currencyCode === 980 && Boolean(s.id)) {
        incomingUah.push(s);
      }
    }
  }

  if (incomingUah.length === 0) {
    return { checked: true, confirmedOrderIds: [] };
  }
  const ordersByKopiykas = new Map<number, typeof pendingMonoOrders>();
  for (const order of pendingMonoOrders) {
    const kop = Math.round(parseFloat(String(order.amount)) * 100);
    if (!Number.isFinite(kop) || kop <= 0) continue;
    const list = ordersByKopiykas.get(kop) ?? [];
    list.push(order);
    ordersByKopiykas.set(kop, list);
  }

  const confirmedOrderIds: number[] = [];

  for (const tx of incomingUah) {
    const matchingOrders = ordersByKopiykas.get(tx.amount);
    if (!matchingOrders || matchingOrders.length === 0) continue;

    const alreadyUsed = await db
      .select({ id: botOrdersTable.id })
      .from(botOrdersTable)
      .where(eq(botOrdersTable.monoTxId, tx.id))
      .limit(1);

    if (alreadyUsed.length > 0) continue;

    const eligible = matchingOrders.filter(
      (o) => new Date(o.createdAt).getTime() <= tx.time * 1000 + 10 * 60_000,
    );

    if (eligible.length === 0) continue;

    if (eligible.length > 1) {
      const warnKey = `${tx.id}:${tx.amount}`;
      if (!warnedDuplicateAmounts.has(warnKey)) {
        warnedDuplicateAmounts.add(warnKey);
        const orderIds = eligible.map((o) => `#${o.id}`).join(", ");
        await notifyAdmins(
          `⚠️ <b>КОЛІЗІЯ ОПЛАТИ MONOBANK (${(tx.amount / 100).toFixed(2)} грн)</b>\n\n` +
            `Надійшов платіж <code>${tx.id}</code> на суму <b>${(tx.amount / 100).toFixed(2)} грн</b>, але зараз очікують <b>${eligible.length} замовлення</b> з однаковою сумою (${orderIds}).\n\n` +
            `🛡️ Щоб не видати зірки двічі за одну оплату, автопідтвердження пропущено. Підтвердіть потрібне замовлення вручну.`,
        );
      }
      continue;
    }

    const targetOrder = eligible[0];

    const [confirmedOrder] = await db
      .update(botOrdersTable)
      .set({
        status: "confirmed",
        monoTxId: tx.id,
        adminNote: targetOrder.adminNote
          ? `${targetOrder.adminNote} | Mono auto: ${tx.id}`
          : `Mono auto: ${tx.id}`,
      })
      .where(
        and(
          eq(botOrdersTable.id, targetOrder.id),
          eq(botOrdersTable.status, "pending"),
          isNull(botOrdersTable.monoTxId),
        ),
      )
      .returning();

    if (!confirmedOrder) continue;

    confirmedOrderIds.push(confirmedOrder.id);
    ordersByKopiykas.set(
      tx.amount,
      matchingOrders.filter((o) => o.id !== targetOrder.id),
    );

    logger.info(
      { orderId: confirmedOrder.id, monoTxId: tx.id, amount: confirmedOrder.amount },
      "Order auto-confirmed via Monobank API",
    );

    const [user] = await db
      .select()
      .from(botUsersTable)
      .where(eq(botUsersTable.id, confirmedOrder.userId))
      .limit(1);

    if (user && Number(confirmedOrder.bonusStarsUsed ?? 0) > 0) {
      const nextBalance = Math.max(
        0,
        Number(user.balance) - Number(confirmedOrder.bonusStarsUsed),
      );
      await db
        .update(botUsersTable)
        .set({ balance: String(nextBalance) })
        .where(eq(botUsersTable.id, user.id));
    }

    try {
      const { bot, setUserReviewState } = await import("./index");
      const { mainMenuKeyboard, starsRatingKeyboard } = await import("./keyboards");

      if (user) {
        if (confirmedOrder.type === "stars") {
          await bot.sendMessage(
            user.telegramId,
            `✅ <b>ОПЛАТУ ЗАМОВЛЕННЯ #${confirmedOrder.id} ПІДТВЕРДЖЕНО!</b>\n\n` +
              `⭐ Кількість: <b>${confirmedOrder.stars} Stars</b>\n` +
              `💰 Сума: <b>${confirmedOrder.amount} грн</b>\n\n` +
              `⏳ Зірки відправлено в чергу на автоматичне зарахування (10–60 секунд).`,
            { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
          );
        } else {
          await bot.sendMessage(
            user.telegramId,
            `🎉 <b>ОПЛАТУ ЗАМОВЛЕННЯ #${confirmedOrder.id} ПІДТВЕРДЖЕНО!</b>\n\n` +
              `💰 Сума: <b>${confirmedOrder.amount} грн</b>\n✨ Дякуємо за покупку!`,
            { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
          );
          setUserReviewState(Number(user.telegramId), confirmedOrder.id);
          await bot.sendMessage(
            user.telegramId,
            `✨ Будь ласка, залиште відгук за замовлення #${confirmedOrder.id} — за нього ви отримаєте <b>+1 ⭐️</b>:`,
            { parse_mode: "HTML", reply_markup: starsRatingKeyboard() },
          );
        }
      }
    } catch (e) {
      logger.warn({ e, orderId: confirmedOrder.id }, "Failed to notify user on Mono auto-confirm");
    }

    await notifyAdmins(
      `🐱✅ <b>АВТОПІДТВЕРДЖЕННЯ MONOBANK (Замовлення #${confirmedOrder.id})</b>\n\n` +
        `👤 Клієнт: ${user ? `@${user.username ?? user.firstName} (ID: <code>${user.telegramId}</code>)` : confirmedOrder.userId}\n` +
        `💰 Сума: <b>${confirmedOrder.amount} грн</b>\n` +
        `🧾 ID транзакції: <code>${tx.id}</code>\n` +
        (confirmedOrder.type === "stars"
          ? `⭐ Автовидачу <b>${confirmedOrder.stars} Stars</b> запущено в TonExpress.`
          : `💎 Тип: ${confirmedOrder.type}`),
    );

    if (confirmedOrder.type === "stars") {
      void dispatchStarsOrder(confirmedOrder.id);
    }
  }

  return { checked: true, confirmedOrderIds };
}

let monoTimer: NodeJS.Timeout | null = null;
let isMonoChecking = false;

export async function startMonobankPoller() {
  if (monoTimer) return;
  await ensureMonoColumn();

  if (!MONOBANK_TOKEN) {
    logger.warn("MONOBANK_TOKEN is not set; Monobank auto-verification is disabled");
    return;
  }

  logger.info("Starting Monobank payment auto-verification poller");
  monoTimer = setInterval(() => {
    if (isMonoChecking) return;
    isMonoChecking = true;
    void checkMonobankPayments(false).finally(() => {
      isMonoChecking = false;
    });
  }, POLL_INTERVAL_MS);
}
