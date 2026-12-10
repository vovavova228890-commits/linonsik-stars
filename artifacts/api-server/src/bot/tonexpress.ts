import { db, botOrdersTable, botUsersTable } from "@workspace/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { logger } from "../lib/logger";

const TONEXPRESS_BASE_URL = (
  process.env.TONEXPRESS_BASE_URL || "https://depth-platypus-armory.ngrok-free.dev"
).replace(/\/+$/, "");

const TONEXPRESS_API_KEY = process.env.TONEXPRESS_API_KEY ?? "";
const POLL_INTERVAL_MS = 7000;

interface TonExpressOrder {
  id: number;
  ext_id?: string;
  status: "queued" | "processing" | "done" | "failed" | "review";
  error?: string | null;
}

interface TonExpressResponse {
  ok: boolean;
  order?: TonExpressOrder;
  error?: string;
}

const ERROR_DESCRIPTIONS: Record<string, string> = {
  unauthorized: "Невірний TONEXPRESS_API_KEY",
  bad_username: "Невірний або неіснуючий @username отримувача",
  bad_stars: "Некоректна кількість зірок (має бути від 50 до 10 000)",
  insufficient_balance: "Недостатньо TON на балансі TonExpress",
  daily_limit: "Перевищено добовий ліміт (50 TON) у TonExpress",
  service_paused: "Видача зірок тимчасово призупинена на стороні TonExpress",
  missing_username: "У покупця відсутній @username у профілі Telegram",
};

function formatError(code?: string | null): string {
  if (!code) return "Невідома помилка API";
  return ERROR_DESCRIPTIONS[code] ? `${code} (${ERROR_DESCRIPTIONS[code]})` : code;
}

function normalizeUsername(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  if (!cleaned) return null;
  return `@${cleaned}`;
}

async function tonExpressRequest(path: string, init?: RequestInit): Promise<TonExpressResponse> {
  if (!TONEXPRESS_API_KEY) {
    throw new Error("TONEXPRESS_API_KEY is not configured");
  }

  const response = await fetch(`${TONEXPRESS_BASE_URL}${path}`, {
    ...init,
    headers: {
      "X-API-Key": TONEXPRESS_API_KEY,
      "ngrok-skip-browser-warning": "1",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let data: TonExpressResponse;
  try {
    data = JSON.parse(text) as TonExpressResponse;
  } catch {
    throw new Error(`TonExpress invalid JSON (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }

  return data;
}

async function notifyAdminsAboutDelivery(
  text: string,
  buttons?: Array<Array<{ text: string; callback_data: string }>>,
) {
  try {
    const { bot } = await import("./index");
    const adminEnvName = process.env.BOT_INSTANCE === "second" ? "ADMIN_IDS_SECOND" : "ADMIN_IDS";
    const adminIds = (process.env[adminEnvName] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const adminId of adminIds) {
      try {
        await bot.sendMessage(adminId, text, {
          parse_mode: "HTML",
          ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
        });
      } catch (e) {
        logger.warn({ e, adminId }, "Failed to send TonExpress admin alert");
      }
    }
  } catch (e) {
    logger.error({ e }, "Failed to load bot for admin alert");
  }
}

function failedOrderButtons(orderId: number) {
  return [
    [
      { text: "🔄 Повторити автовидачу", callback_data: `admin_retry_stars:${orderId}` },
      { text: "✅ Видано вручну", callback_data: `admin_manual_done:${orderId}` },
    ],
  ];
}

async function handleOrderFinalized(
  order: typeof botOrdersTable.$inferSelect,
  apiOrder: TonExpressOrder,
) {
  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.id, order.userId))
    .limit(1);

  if (apiOrder.status === "done") {
    const [updated] = await db
      .update(botOrdersTable)
      .set({
        tonexpressOrderId: apiOrder.id,
        tonexpressStatus: "done",
        tonexpressError: null,
      })
      .where(
        and(
          eq(botOrdersTable.id, order.id),
          inArray(botOrdersTable.tonexpressStatus, ["submitting", "queued", "processing", "review"]),
        ),
      )
      .returning();

    if (!updated) return;

    logger.info(
      { orderId: order.id, tonexpressOrderId: apiOrder.id, stars: order.stars },
      "TonExpress Stars order completed",
    );

    if (user) {
      try {
        const { bot, setUserReviewState } = await import("./index");
        const { mainMenuKeyboard, starsRatingKeyboard } = await import("./keyboards");
        const recipientText = order.forUsername ? ` для @${order.forUsername.replace(/^@/, "")}` : "";

        await bot.sendMessage(
          user.telegramId,
          `🌟 <b>ЗІРКИ УСПІШНО ЗАРАХОВАНО!</b>\n\n` +
            `⭐ Нараховано: <b>${order.stars} Stars</b>${recipientText}\n` +
            `📋 Замовлення: <b>#${order.id}</b>\n\n` +
            `✨ Дякуємо за покупку!`,
          { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
        );

        setUserReviewState(Number(user.telegramId), order.id);
        await bot.sendMessage(
          user.telegramId,
          `✨ Будь ласка, залиште відгук за замовлення #${order.id} — за нього ви отримаєте <b>+1 ⭐️</b>:`,
          { parse_mode: "HTML", reply_markup: starsRatingKeyboard() },
        );
      } catch (e) {
        logger.warn({ e, orderId: order.id }, "Failed to notify user about delivered Stars");
      }
    }
    return;
  }

  if (apiOrder.status === "failed") {
    const errCode = apiOrder.error ?? "failed";
    const [updated] = await db
      .update(botOrdersTable)
      .set({
        tonexpressOrderId: apiOrder.id,
        tonexpressStatus: "failed",
        tonexpressError: errCode,
      })
      .where(
        and(
          eq(botOrdersTable.id, order.id),
          inArray(botOrdersTable.tonexpressStatus, ["submitting", "queued", "processing", "review"]),
        ),
      )
      .returning();

    if (!updated) return;

    logger.error(
      { orderId: order.id, tonexpressOrderId: apiOrder.id, error: errCode },
      "TonExpress Stars order failed",
    );

    await notifyAdminsAboutDelivery(
      `❌ <b>ПОМИЛКА АВТОВИДАЧІ STARS (Замовлення #${order.id})</b>\n\n` +
        `🆔 TonExpress ID: <code>${apiOrder.id}</code>\n` +
        `👤 Клієнт: ${user ? `@${user.username ?? user.firstName} (ID: <code>${user.telegramId}</code>)` : order.userId}\n` +
        `⭐ Кількість: <b>${order.stars} Stars</b>\n` +
        `🎯 Отримувач: <b>${order.forUsername ? `@${order.forUsername.replace(/^@/, "")}` : user?.username ? `@${user.username}` : "не вказано"}</b>\n` +
        `⚠️ Причина: <code>${formatError(errCode)}</code>\n\n` +
        `ℹ️ Кошти в TON автоматично повернулися на баланс TonExpress. Потрібне ручне втручання адміністратора.`,
            failedOrderButtons(order.id),
    );
    return;
  }

  if (apiOrder.status === "review") {
    const wasAlreadyReview = order.tonexpressStatus === "review";
    await db
      .update(botOrdersTable)
      .set({
        tonexpressOrderId: apiOrder.id,
        tonexpressStatus: "review",
      })
      .where(eq(botOrdersTable.id, order.id));

    if (!wasAlreadyReview) {
      logger.warn(
        { orderId: order.id, tonexpressOrderId: apiOrder.id },
        "TonExpress Stars order entered manual review",
      );
      await notifyAdminsAboutDelivery(
        `⏳ <b>ЗАМОВЛЕННЯ #${order.id} НА РУЧНІЙ ПЕРЕВІРЦІ TONEXPRESS</b>\n\n` +
          `🆔 TonExpress ID: <code>${apiOrder.id}</code>\n` +
          `⭐ Кількість: <b>${order.stars} Stars</b>\n` +
          `ℹ️ Підтвердження від Fragment ще не надійшло. Повторний запит <b>не</b> створюється — бот продовжує очікувати фінальний статус.`,
      );
    }
    return;
  }

  if (order.tonexpressStatus !== apiOrder.status || !order.tonexpressOrderId) {
    await db
      .update(botOrdersTable)
      .set({
        tonexpressOrderId: apiOrder.id,
        tonexpressStatus: apiOrder.status,
      })
      .where(eq(botOrdersTable.id, order.id));
  }
}

export async function dispatchStarsOrder(orderId: number): Promise<void> {
  const [order] = await db
    .select()
    .from(botOrdersTable)
    .where(eq(botOrdersTable.id, orderId))
    .limit(1);

  if (!order || order.type !== "stars") return;
  if (order.status !== "confirmed") {
    logger.warn({ orderId, status: order.status }, "dispatchStarsOrder: order is not confirmed yet");
    return;
  }

  const extId = order.tonexpressExtId || `linonsik-stars-${order.id}`;

  const [claimed] = await db
    .update(botOrdersTable)
    .set({
      tonexpressStatus: "submitting",
      tonexpressExtId: extId,
    })
    .where(and(eq(botOrdersTable.id, order.id), isNull(botOrdersTable.tonexpressStatus)))
    .returning();

  if (!claimed) {
    logger.info(
      { orderId: order.id, currentStatus: order.tonexpressStatus },
      "dispatchStarsOrder: already claimed or processed, skipping duplicate dispatch",
    );
    return;
  }

  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.id, claimed.userId))
    .limit(1);

  const targetUsername = normalizeUsername(claimed.forUsername || user?.username);
  const starsCount = Number(claimed.stars ?? 0);

  if (!targetUsername) {
    await db
      .update(botOrdersTable)
      .set({
        tonexpressStatus: "failed",
        tonexpressError: "missing_username",
      })
      .where(eq(botOrdersTable.id, claimed.id));

    logger.warn({ orderId: claimed.id }, "Cannot dispatch Stars: target user has no @username");
    await notifyAdminsAboutDelivery(
      `⚠️ <b>НЕ ВДАЛОСЯ ВІДПРАВИТИ STARS (Замовлення #${claimed.id})</b>\n\n` +
        `👤 Клієнт: ${user?.firstName ?? "Користувач"} (ID: <code>${user?.telegramId ?? claimed.userId}</code>)\n` +
        `⭐ Кількість: <b>${starsCount} Stars</b>\n` +
        `❌ Причина: У отримувача не встановлено <b>@username</b> у Telegram.\n\n` +
        `Запит у TonExpress не надсилався. Зв'яжіться з покупцем для уточнення @username.`,
            failedOrderButtons(claimed.id),
    );
    return;
  }

  if (!Number.isInteger(starsCount) || starsCount < 50 || starsCount > 10000) {
    await db
      .update(botOrdersTable)
      .set({
        tonexpressStatus: "failed",
        tonexpressError: "bad_stars",
      })
      .where(eq(botOrdersTable.id, claimed.id));

    logger.warn({ orderId: claimed.id, starsCount }, "Cannot dispatch Stars: invalid stars count");
    await notifyAdminsAboutDelivery(
      `⚠️ <b>НЕ ВДАЛОСЯ ВІДПРАВИТИ STARS (Замовлення #${claimed.id})</b>\n\n` +
      
        `❌ Причина: Некоректна кількість зірок (<b>${starsCount}</b>). TonExpress приймає від 50 до 10 000 Stars.`,
            failedOrderButtons(claimed.id),
    );
    return;
  }

  await submitToTonExpress(claimed, targetUsername, starsCount, extId);
}
async function submitToTonExpress(
  order: typeof botOrdersTable.$inferSelect,
  targetUsername: string,
  starsCount: number,
  extId: string,
) {
  try {
    logger.info(
      { orderId: order.id, extId, username: targetUsername, stars: starsCount },
      "Sending POST /b2b/v1/stars to TonExpress",
    );

    const res = await tonExpressRequest("/b2b/v1/stars", {
      method: "POST",
      body: JSON.stringify({
        username: targetUsername,
        stars: starsCount,
        ext_id: extId,
      }),
    });

    if (!res.ok || !res.order) {
      const errCode = res.error || "unknown_api_error";
      await db
        .update(botOrdersTable)
        .set({
          tonexpressStatus: "failed",
          tonexpressError: errCode,
        })
        .where(eq(botOrdersTable.id, order.id));

      logger.error({ orderId: order.id, extId, error: errCode }, "TonExpress rejected Stars creation");
      await notifyAdminsAboutDelivery(
        `❌ <b>ПОМИЛКА СТВОРЕННЯ ЗАМОВЛЕННЯ В TONEXPRESS (#${order.id})</b>\n\n` +
          `🎯 Отримувач: <b>${targetUsername}</b>\n` +
          `⭐ Кількість: <b>${starsCount} Stars</b>\n` +
          `⚠️ Помилка API: <code>${formatError(errCode)}</code>`,
                failedOrderButtons(order.id),
      );
      return;
    }

    logger.info(
      { orderId: order.id, tonexpressOrderId: res.order.id, status: res.order.status },
      "TonExpress Stars order accepted",
    );

    await handleOrderFinalized(order, res.order);
  } catch (err) {
    logger.error({ err, orderId: order.id, extId }, "Network/unexpected error calling TonExpress");
  }
}

let pollTimer: NodeJS.Timeout | null = null;
let isPolling = false;

async function pollPendingTonExpressOrders() {
  if (isPolling || !TONEXPRESS_API_KEY) return;
  isPolling = true;

  try {
    const activeOrders = await db
      .select()
      .from(botOrdersTable)
      .where(
        and(
          eq(botOrdersTable.type, "stars"),
          eq(botOrdersTable.status, "confirmed"),
          inArray(botOrdersTable.tonexpressStatus, ["submitting", "queued", "processing", "review"]),
        ),
      );

    for (const order of activeOrders) {
      try {
        if (order.tonexpressStatus === "submitting" && !order.tonexpressOrderId) {
          const [user] = await db
            .select()
            .from(botUsersTable)
            .where(eq(botUsersTable.id, order.userId))
            .limit(1);
          const targetUsername = normalizeUsername(order.forUsername || user?.username);
          const extId = order.tonexpressExtId || `linonsik-stars-${order.id}`;
          if (targetUsername && order.stars) {
            await submitToTonExpress(order, targetUsername, order.stars, extId);
          }
          continue;
        }

        const lookupId = order.tonexpressOrderId ?? order.tonexpressExtId;
        if (!lookupId) continue;

        const res = await tonExpressRequest(`/b2b/v1/orders/${encodeURIComponent(String(lookupId))}`, {
          method: "GET",
        });

        if (!res.ok || !res.order) {
          logger.warn(
            { orderId: order.id, lookupId, error: res.error },
            "TonExpress status check returned non-ok response",
          );
          continue;
        }

        await handleOrderFinalized(order, res.order);
      } catch (orderErr) {
        logger.error({ err: orderErr, orderId: order.id }, "Failed to poll TonExpress order status");
      }
    }
  } catch (err) {
    logger.error({ err }, "TonExpress poller tick error");
  } finally {
    isPolling = false;
  }
}

async function ensureTonExpressColumns() {
  const tableName = process.env.BOT_INSTANCE === "second" ? "second_bot_orders" : "bot_orders";
  try {
    await db.execute(
      sql.raw(`ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS tonexpress_order_id INTEGER, ADD COLUMN IF NOT EXISTS tonexpress_ext_id TEXT UNIQUE, ADD COLUMN IF NOT EXISTS tonexpress_status TEXT, ADD COLUMN IF NOT EXISTS tonexpress_error TEXT;`),
    );
    logger.info({ tableName }, "TonExpress database columns verified");
  } catch (e) {
    logger.error({ e, tableName }, "Failed to ensure TonExpress database columns");
  }
}

export async function startTonExpressPoller() {
  if (pollTimer) return;
  await ensureTonExpressColumns();

  if (!TONEXPRESS_API_KEY) {
    logger.warn("TONEXPRESS_API_KEY is not set; TonExpress auto-delivery poller is disabled");
    return;
  }

  logger.info("Starting TonExpress Stars delivery poller");
  void pollPendingTonExpressOrders();
  pollTimer = setInterval(() => {
    void pollPendingTonExpressOrders();
  }, POLL_INTERVAL_MS);
}
export async function startManualStarsCheck(orderId: number): Promise<{ ok: boolean; message: string }> {
  const [order] = await db
    .select()
    .from(botOrdersTable)
    .where(eq(botOrdersTable.id, orderId))
    .limit(1);

  if (!order) {
    return { ok: false, message: "❌ Замовлення не знайдено." };
  }
  if (order.tonexpressStatus === "done") {
    return { ok: false, message: "ℹ️ Це замовлення вже виконано." };
  }

  await db
    .update(botOrdersTable)
    .set({
      tonexpressStatus: "manual_check",
      tonexpressError: null,
    })
    .where(eq(botOrdersTable.id, order.id));

  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.id, order.userId))
    .limit(1);

  const recipient = order.forUsername
    ? `@${order.forUsername.replace(/^@/, "")}`
    : user?.username
      ? `@${user.username}`
      : "не вказано";

  await notifyAdminsAboutDelivery(
    `🔍 <b>ЗАМОВЛЕННЯ #${order.id} НА РУЧНІЙ ПЕРЕВІРЦІ</b>\n\n` +
      `👤 Клієнт: ${user ? `@${user.username ?? user.firstName} (ID: <code>${user.telegramId}</code>)` : order.userId}\n` +
      `🎯 Отримувач: <b>${recipient}</b>\n` +
      `⭐ Кількість: <b>${order.stars ?? 0} Stars</b>\n` +
      `💰 Сума: <b>${order.amount} грн</b>\n\n` +
      `ℹ️ Запит у TonExpress <b>не</b> надсилався. Перевірте оплату та оберіть дію нижче:`,
    [
      [
        { text: "✅ Видано вручну", callback_data: `admin_manual_done:${order.id}` },
        { text: "🤖 Відправити через API", callback_data: `admin_confirm:${order.id}` },
      ],
      [
        { text: "❌ Відхилити замовлення", callback_data: `admin_reject:${order.id}` },
      ],
    ],
  );

  return { ok: true, message: `🔍 Замовлення #${order.id} переведено на ручну перевірку (без відправки в API).` };
}
export async function retryStarsOrder(orderId: number): Promise<{ ok: boolean; message: string }> {
  const [order] = await db
    .select()
    .from(botOrdersTable)
    .where(eq(botOrdersTable.id, orderId))
    .limit(1);

  if (!order || order.type !== "stars") {
    return { ok: false, message: "❌ Замовлення не знайдено." };
  }
  if (order.tonexpressStatus === "done") {
    return { ok: false, message: "ℹ️ Це замовлення вже виконано." };
  }
  if (order.tonexpressStatus && !["failed", "manual_check"].includes(order.tonexpressStatus)) {
    return { ok: false, message: `⏳ Замовлення зараз у статусі "${order.tonexpressStatus}", повтор заборонено.` };
  }

  const newExtId = `linonsik-stars-${order.id}-r${Date.now()}`;
  await db
    .update(botOrdersTable)
    .set({
      status: "confirmed",
      tonexpressStatus: null,
      tonexpressOrderId: null,
      tonexpressError: null,
      tonexpressExtId: newExtId,
    })
    .where(eq(botOrdersTable.id, order.id));

  void dispatchStarsOrder(order.id);
  return { ok: true, message: `🔄 Замовлення #${order.id} повторно відправлено в TonExpress.` };
}

export async function markStarsOrderManualDone(orderId: number): Promise<{ ok: boolean; message: string }> {
  const [order] = await db
    .select()
    .from(botOrdersTable)
    .where(eq(botOrdersTable.id, orderId))
    .limit(1);

  if (!order) {
    return { ok: false, message: "❌ Замовлення не знайдено." };
  }
  if (order.tonexpressStatus === "done") {
    return { ok: false, message: "ℹ️ Це замовлення вже відмічено як виконане." };
  }

  const wasAlreadyConfirmed = order.status === "confirmed";

  await db
    .update(botOrdersTable)
    .set({
      status: "confirmed",
      tonexpressStatus: "done",
      tonexpressError: null,
    })
    .where(eq(botOrdersTable.id, order.id));

  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.id, order.userId))
    .limit(1);

  if (user) {
    if (!wasAlreadyConfirmed && Number(order.bonusStarsUsed ?? 0) > 0) {
      const nextBalance = Math.max(0, Number(user.balance) - Number(order.bonusStarsUsed));
      await db
        .update(botUsersTable)
        .set({ balance: String(nextBalance) })
        .where(eq(botUsersTable.id, user.id));
    }

    try {
      const { bot, setUserReviewState } = await import("./index");
      const { mainMenuKeyboard, starsRatingKeyboard } = await import("./keyboards");
      const recipientText = order.forUsername ? ` для @${order.forUsername.replace(/^@/, "")}` : "";

      await bot.sendMessage(
        user.telegramId,
        `🌟 <b>ЗІРКИ УСПІШНО ЗАРАХОВАНО!</b>\n\n` +
          `⭐ Нараховано: <b>${order.stars} Stars</b>${recipientText}\n` +
          `📋 Замовлення: <b>#${order.id}</b>\n\n` +
          `✨ Дякуємо за покупку!`,
        { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
      );

      setUserReviewState(Number(user.telegramId), order.id);
      await bot.sendMessage(
        user.telegramId,
        `✨ Будь ласка, залиште відгук за замовлення #${order.id} — за нього ви отримаєте <b>+1 ⭐️</b>:`,
        { parse_mode: "HTML", reply_markup: starsRatingKeyboard() },
      );
    } catch (e) {
      logger.warn({ e, orderId: order.id }, "Failed to notify user on manual Stars completion");
      return { ok: true, message: `✅ Замовлення #${order.id} виконано вручну, але не вдалося надіслати сповіщення клієнту.` };
    }
  }

  return { ok: true, message: `✅ Замовлення #${order.id} відмічено як видане вручну. Клієнту надіслано сповіщення та запит на відгук.` };
}
