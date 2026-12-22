import TelegramBot from "node-telegram-bot-api";
import type { Express } from "express";
import { createHash } from "node:crypto";
import { db } from "@workspace/db";
import {
  botUsersTable,
  botOrdersTable,
  botReviewsTable,
  botBonusWithdrawalsTable,
  botConversationStatesTable,
  botPromocodesTable,
  botPromocodeUsagesTable,
} from "@workspace/db";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { logger } from "../lib/logger";
import {
  mainMenuKeyboard,
  forWhomKeyboard,
  starsAmountsKeyboard,
  paymentKeyboard,
  orderActionsKeyboard,
  adminMenuKeyboard,
  cancelKeyboard,
  supportReplyKeyboard,
  reviewsKeyboard,
  starsRatingKeyboard,
  reviewModerationKeyboard,
  reviewPhotoKeyboard,
  reviewTextKeyboard,
  premiumKeyboard,
  calculatorExitKeyboard,
  calculatorModeKeyboard,
  bonusProfileKeyboard,
  bonusOrderKeyboard,
  bonusWithdrawalAdminKeyboard,
} from "./keyboards";
import { getSetting, setSetting, getAllSettings, starsPrice } from "./settings";
import { getCustomButtons, refreshCustomMenuButtons } from "./customButtons";
import { processBonusWithdrawal } from "./bonusWithdrawals";
import {
  dispatchStarsOrder,
  startTonExpressPoller,
  startManualStarsCheck,
  retryStarsOrder,
  markStarsOrderManualDone,
} from "./tonexpress";
import { startMonobankPoller, checkMonobankPayments } from "./monobank";

const BOT_INSTANCE = process.env.BOT_INSTANCE === "second" ? "second" : "primary";
const tokenEnvName = BOT_INSTANCE === "second" ? "BOT_TOKEN_SECOND" : "BOT_TOKEN";
const adminEnvName = BOT_INSTANCE === "second" ? "ADMIN_IDS_SECOND" : "ADMIN_IDS";
const TOKEN = process.env[tokenEnvName];
if (!TOKEN) throw new Error(`${tokenEnvName} is required for ${BOT_INSTANCE} bot`);

const ADMIN_IDS = (process.env[adminEnvName] ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const USE_WEBHOOK = process.env.NODE_ENV === "production";
export const bot = new TelegramBot(
  TOKEN,
  USE_WEBHOOK
    ? {}
    : {
        polling: {
          interval: 1000,
          autoStart: true,
          params: { timeout: 30 },
        },
      },
);

void refreshCustomMenuButtons().catch((e) => {
  logger.warn({ e }, "Failed to load custom menu buttons");
});

// ─── State machine ────────────────────────────────────────────────────────────
interface UserState {
  step: string;
  data: Record<string, unknown>;
}
const userStates = new Map<number, UserState>();
export function setUserReviewState(telegramUserId: number, orderId: number) {
  setState(telegramUserId, "await_review_rating", { orderId });
}

function setState(chatId: number, step: string, data: Record<string, unknown> = {}) {
  userStates.set(chatId, { step, data });
  void db
    .insert(botConversationStatesTable)
    .values({ telegramId: chatId, step, data })
    .onConflictDoUpdate({
      target: botConversationStatesTable.telegramId,
      set: { step, data, updatedAt: new Date() },
    })
    .catch((e) => logger.error({ e, chatId }, "Failed to persist Telegram conversation state"));
}

async function getState(chatId: number): Promise<UserState> {
  const cached = userStates.get(chatId);
  if (cached) return cached;
  const [saved] = await db
    .select({
      step: botConversationStatesTable.step,
      data: botConversationStatesTable.data,
    })
    .from(botConversationStatesTable)
    .where(eq(botConversationStatesTable.telegramId, chatId))
    .limit(1);
  const state = saved ?? { step: "idle", data: {} };
  userStates.set(chatId, state);
  return state;
}

function clearState(chatId: number) {
  userStates.delete(chatId);
  void db
    .delete(botConversationStatesTable)
    .where(eq(botConversationStatesTable.telegramId, chatId))
    .catch((e) => logger.error({ e, chatId }, "Failed to clear Telegram conversation state"));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function isAdmin(chatId: number): boolean {
  return ADMIN_IDS.includes(String(chatId));
}

async function isBlockedUser(chatId: number): Promise<boolean> {
  if (isAdmin(chatId)) return false;
  const [user] = await db
    .select({ isBlocked: botUsersTable.isBlocked })
    .from(botUsersTable)
    .where(eq(botUsersTable.telegramId, String(chatId)))
    .limit(1);
  return Boolean(user?.isBlocked);
}

async function denyBlockedUser(chatId: number) {
  clearState(chatId);
  await bot.sendMessage(
    chatId,
    "⛔ Ваш доступ до бота заблоковано адміністратором. Зверніться до підтримки."
  );
}

async function ensureUser(msg: TelegramBot.Message) {
  const tg = msg.from!;
  const telegramId = String(tg.id);

  // /start and other Telegram updates can arrive concurrently. The insert
  // must be conflict-safe instead of relying on a select-then-insert check.
  await db
    .insert(botUsersTable)
    .values({
      telegramId,
      username: tg.username ?? null,
      firstName: tg.first_name,
      lastName: tg.last_name ?? null,
    })
    .onConflictDoNothing({ target: botUsersTable.telegramId });

  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.telegramId, telegramId))
    .limit(1);
  if (!user) {
    throw new Error(`Failed to ensure Telegram user ${telegramId}`);
  }
  return user;
}

async function hasConfirmedOrder(chatId: number): Promise<boolean> {
  const [user] = await db
    .select({ id: botUsersTable.id })
    .from(botUsersTable)
    .where(eq(botUsersTable.telegramId, String(chatId)))
    .limit(1);
  if (!user) return false;

  const [order] = await db
    .select({ id: botOrdersTable.id })
    .from(botOrdersTable)
    .where(and(eq(botOrdersTable.userId, user.id), eq(botOrdersTable.status, "confirmed")))
    .limit(1);
  return Boolean(order);
}

async function getConfirmedOrderForUser(chatId: number, orderId: number) {
  const [user] = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.telegramId, String(chatId)))
    .limit(1);
  if (!user) return null;

  const [order] = await db
    .select()
    .from(botOrdersTable)
    .where(
      and(
        eq(botOrdersTable.id, orderId),
        eq(botOrdersTable.userId, user.id),
        eq(botOrdersTable.status, "confirmed"),
      ),
    )
    .limit(1);
  return order ? { user, order } : null;
}

async function getReviewBonusTotal(userId: number): Promise<number> {
  const reviews = await db
    .select({ bonusStars: botReviewsTable.bonusStars })
    .from(botReviewsTable)
    .where(eq(botReviewsTable.userId, userId));
  return reviews.reduce((total, review) => total + Number(review.bonusStars ?? 0), 0);
}

async function getPurchasedStarsTotal(userId: number): Promise<number> {
  const orders = await db
    .select({ stars: botOrdersTable.stars })
    .from(botOrdersTable)
    .where(and(eq(botOrdersTable.userId, userId), eq(botOrdersTable.status, "confirmed")));
  return orders.reduce((total, order) => total + Number(order.stars ?? 0), 0);
}

export async function moderateReview(
  reviewId: number,
  action: "approve" | "reject",
): Promise<{ ok: boolean; message: string }> {
  const [review] = await db
    .select()
    .from(botReviewsTable)
    .where(eq(botReviewsTable.id, reviewId))
    .limit(1);
  if (!review) return { ok: false, message: "Відгук не знайдено." };
  if (review.status !== "pending") {
    return { ok: false, message: "Цей відгук уже оброблено." };
  }

  const [user] = await db.select().from(botUsersTable).where(eq(botUsersTable.id, review.userId)).limit(1);
  const [order] = await db.select().from(botOrdersTable).where(eq(botOrdersTable.id, review.orderId)).limit(1);
  if (!user || !order) return { ok: false, message: "Дані клієнта або замовлення не знайдено." };

  if (action === "reject") {
    const [rejected] = await db
      .update(botReviewsTable)
      .set({ status: "rejected", moderatedAt: new Date() })
      .where(and(eq(botReviewsTable.id, reviewId), eq(botReviewsTable.status, "pending")))
      .returning();
    if (!rejected) return { ok: false, message: "Цей відгук уже оброблено." };
    try {
      await bot.sendMessage(
        user.telegramId,
        `❌ Відгук за замовлення #${order.id} не пройшов перевірку. Ви можете звернутися до підтримки.`,
        { reply_markup: mainMenuKeyboard() },
      );
    } catch {}
    return { ok: true, message: "Відгук відхилено." };
  }

  const [claimed] = await db
    .update(botReviewsTable)
    .set({ status: "publishing", moderatedAt: new Date() })
    .where(and(eq(botReviewsTable.id, reviewId), eq(botReviewsTable.status, "pending")))
    .returning();
  if (!claimed) return { ok: false, message: "Цей відгук уже оброблено." };

  const channelId = await getSetting("reviewChannelId");
  if (!channelId) {
    await db.update(botReviewsTable).set({ status: "pending", moderatedAt: null }).where(eq(botReviewsTable.id, reviewId));
    return { ok: false, message: "Канал відгуків не налаштовано." };
  }

  const totalPurchasedStars = await getPurchasedStarsTotal(user.id);
  const reviewDate = review.createdAt.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" });
  const clientName = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const publicText =
    `╭📊 <b>Замовлення #${order.id}</b>\n` +
    `├🆔 Клієнт: ${escapeHtml(clientName)}\n` +
    `├📝 Коментар: ${escapeHtml(review.comment)}\n` +
    `├📅 Дата: ${reviewDate}\n` +
    `├🌟 Оцінка: ${"⭐️".repeat(review.rating)}\n` +
    `├🛒 Куплено: ${Number(order.stars ?? 0)} ⭐️\n` +
    `╰📚 Всього куплено: ${totalPurchasedStars} ⭐️`;

    const me = await bot.getMe();
  const reviewChannelMarkup: TelegramBot.InlineKeyboardMarkup | undefined = me.username
    ? {
        inline_keyboard: [
                    [{ text: "Перейти в бота", url: new URL(me.username, "https://t.me").toString() }],
        ],
      }
    : undefined;

  try {
    if (review.photoFileId) {
      await bot.sendPhoto(channelId, review.photoFileId, {
        caption: publicText,
        parse_mode: "HTML",
        reply_markup: reviewChannelMarkup,
      });
    } else {
      await bot.sendMessage(channelId, publicText, {
        parse_mode: "HTML",
        reply_markup: reviewChannelMarkup,
      });
    }
  } catch (e) {
    await db.update(botReviewsTable).set({ status: "pending", moderatedAt: null }).where(eq(botReviewsTable.id, reviewId));
    logger.warn({ e, reviewId }, "Failed to publish moderated review");
    return { ok: false, message: "Не вдалося опублікувати відгук у каналі." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(botReviewsTable)
      .set({ status: "approved", bonusStars: 1, moderatedAt: new Date() })
      .where(eq(botReviewsTable.id, reviewId));
    await tx
      .update(botUsersTable)
      .set({ balance: String(Number(user.balance) + 1) })
      .where(eq(botUsersTable.id, user.id));
  });

  const totalBonusStars = await getReviewBonusTotal(user.id);
  try {
    await bot.sendMessage(
      user.telegramId,
      `✅ <b>Ваш відгук опубліковано!</b>\n\n🎁 Нараховано <b>+1 ⭐️</b>.\n📊 Всього бонусів за відгуки: <b>${totalBonusStars} ⭐️</b>`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );
  } catch {}
  return { ok: true, message: "Відгук опубліковано, бонус нараховано." };
}

async function sendStarsPaymentOptions(
  chatId: number,
  stars: number,
  forWhom: string,
  username: string,
  amount: number,
  bonusStarsUsed = 0,
) {
  setState(chatId, "select_payment", {
    stars,
    forWhom,
    friendUsername: username,
    amount,
    bonusStarsUsed,
  });
  const bonusText = bonusStarsUsed > 0 ? `\n🎁 Бонусами додано: <b>+${bonusStarsUsed} ⭐️</b>` : "";
  await bot.sendMessage(
    chatId,
    `⭐ <b>${stars} Stars</b>${bonusText}\n💰 До сплати: <b>${amount} грн</b>\n\nОберіть зручний спосіб оплати:`,
    {
      parse_mode: "HTML",
      reply_markup: paymentKeyboard(stars, forWhom, username, await getPaymentMethods()),
    },
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function notifyAdmins(text: string, orderId?: number) {
  for (const adminId of ADMIN_IDS) {
    try {
      await bot.sendMessage(
        adminId,
        text,
        orderId != null
          ? { parse_mode: "HTML", reply_markup: orderActionsKeyboard(orderId) }
          : { parse_mode: "HTML" }
      );
    } catch (e) {
      logger.warn({ e, adminId }, "Failed to notify admin");
    }
  }
}

// Build the channel link from an ID like @channelusername
function channelLink(channelId: string): string {
  if (channelId.startsWith("@")) return `https://t.me/${channelId.slice(1)}`;
  return "";
}

// Returns only payment methods that have a card configured
async function getPaymentMethods() {
  const [privat, mono, abank] = await Promise.all([
    getSetting("privatCard"),
    getSetting("monoCard"),
    getSetting("abankCard"),
  ]);
  const methods: { key: string; label: string }[] = [];
  if (privat) methods.push({ key: "privat", label: "🍎 ПриватБанк" });
  if (mono)   methods.push({ key: "mono",   label: "🐱 МоноБанк" });
  if (abank)  methods.push({ key: "abank",  label: "🏦 АБанк" });
  // fallback so keyboard is never empty
  if (!methods.length) methods.push({ key: "privat", label: "🍎 ПриватБанк" });
  return methods;
}
interface RequiredChannel {
  id: string;
  url: string;
}

function parseRequiredChannels(raw: string): RequiredChannel[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [rawId, rawUrl] = line.split("|").map((part) => part.trim());
      const url =
                rawUrl ||
        (rawId.startsWith("@")
          ? ["https:/", "t.me", rawId.slice(1)].join("/")
          : "");
      return { id: rawId, url };
    })
    .filter((ch) => Boolean(ch.id));
}

const SUB_OK = new Set(["creator", "administrator", "member"]);

async function ensureChannelSubscription(chatId: number): Promise<boolean> {
  if (isAdmin(chatId)) return true;

  const channels = parseRequiredChannels(await getSetting("requiredChannels"));
  if (channels.length === 0) return true;

  const missing: RequiredChannel[] = [];
  for (const ch of channels) {
    try {
      const member = await bot.getChatMember(ch.id, chatId);
      if (!SUB_OK.has(member.status)) missing.push(ch);
    } catch (e) {
      logger.warn({ e, channelId: ch.id, chatId }, "Subscription check failed");
    }
  }

  if (missing.length === 0) return true;

  const rows: TelegramBot.InlineKeyboardButton[][] = missing
    .filter((ch) => Boolean(ch.url))
    .map((ch, idx) => [
      {
        text: ch.id.startsWith("@") ? `📢 Підписатися (${ch.id})` : `📢 Канал #${idx + 1}`,
        url: ch.url,
      },
    ]);
  rows.push([{ text: "✅ Я підписався", callback_data: "check_sub" }]);

  await bot.sendMessage(
    chatId,
    "🔒 Щоб користуватися ботом, підпишіться на канали нижче і натисніть <b>«✅ Я підписався»</b>.",
    {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: rows },
    },
  );
  return false;
}

// ─── /start ───────────────────────────────────────────────────────────────────
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  if (await isBlockedUser(chatId)) {
    await denyBlockedUser(chatId);
    return;
  }
  clearState(chatId);
  try {
    await ensureUser(msg);
        if (!(await ensureChannelSubscription(chatId))) return;
    await refreshCustomMenuButtons();
    const name = msg.from?.first_name ?? "Друже";
    await bot.sendMessage(
      chatId,
      `✨ <b>ВІТАЄМО У STAR MARKET</b> ✨\n\n🟢 <b>БОТ ОНЛАЙН • ПРАЦЮЄ 24/7</b>\n\n👋 Привіт, ${name}!\n🆔 Ваш ID: <code>${chatId}</code>\n\n⭐ <b>Telegram Stars</b> — для подарунків і реакцій\n💎 <b>Telegram Premium</b> — швидке оформлення\n\n🔐 Безпечна оплата • 📦 Перевірка чека • ⚡ Підтримка\n\n👇 Оберіть потрібну послугу:`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
    );
  } catch (e) {
    logger.warn({ e, chatId }, "/start error");
  }
});

// ─── Admin command ────────────────────────────────────────────────────────────
bot.onText(/\/admin/, async (msg) => {
  const chatId = msg.chat.id;
  if (await isBlockedUser(chatId)) {
    await denyBlockedUser(chatId);
    return;
  }
  if (!isAdmin(chatId)) {
    await bot.sendMessage(chatId, "⛔ Немає доступу.");
    return;
  }
  clearState(chatId);
  await bot.sendMessage(chatId, "🛡 <b>АДМІН-ПАНЕЛЬ</b>\n\nОберіть потрібний розділ нижче:", {
    parse_mode: "HTML",
    reply_markup: adminMenuKeyboard(chatId),
  });
});

// ─── Main message handler ─────────────────────────────────────────────────────
bot.on("message", async (msg) => {
  try {
    await handleMessage(msg);
  } catch (e) {
    logger.error({ e, chatId: msg.chat.id }, "Unhandled error in message handler");
  }
});

async function handleMessage(msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const text = msg.text ?? "";
  const state = await getState(chatId);
  // /start and /admin are handled by their dedicated handlers above.
  // Avoid sending a duplicate response for those commands.
  if (/^\/(start|admin)\b/.test(text)) return;

  if (await isBlockedUser(chatId)) {
    await denyBlockedUser(chatId);
    return;
  }
  if (!(await ensureChannelSubscription(chatId))) return;
  // Exit any active flow immediately. Admins return to their admin menu.
  if (text === "❌ Скасувати" || text === "🚪 Вийти") {
    clearState(chatId);
    await bot.sendMessage(chatId, "✅ Вихід виконано.", {
      reply_markup: isAdmin(chatId) ? adminMenuKeyboard(chatId) : mainMenuKeyboard(),
    });
    return;
  }

  // ── Photo receipt ──────────────────────────────────────────────────────────
  if (msg.photo && state.step === "await_receipt") {
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    const { stars, forWhom, friendUsername, paymentMethod, amount, productType, premiumLabel } = state.data as Record<
      string,
      string | number
    >;
    const isPremium = productType === "premium";
    const purchaseTime = new Intl.DateTimeFormat("uk-UA", {
      timeZone: "Europe/Kyiv",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());

        const user = await ensureUser(msg);
    const existingOrderId = Number((state.data as any).existingOrderId ?? 0);
    let order: typeof botOrdersTable.$inferSelect | undefined;

    if (existingOrderId > 0) {
      const [updatedExisting] = await db
        .update(botOrdersTable)
        .set({ receiptFileId: fileId })
        .where(and(eq(botOrdersTable.id, existingOrderId), eq(botOrdersTable.userId, user.id)))
        .returning();
      order = updatedExisting;
    }

    if (!order) {
      const [inserted] = await db
        .insert(botOrdersTable)
        .values({
          userId: user.id,
          type: isPremium ? "premium" : "stars",
          stars: isPremium ? null : Number(stars),
          bonusStarsUsed: isPremium ? 0 : Number((state.data as any).bonusStarsUsed ?? 0),
          amount: String(amount),
          paymentMethod: String(paymentMethod),
          receiptFileId: fileId,
          adminNote: isPremium ? String(premiumLabel || "Telegram Premium") : null,
          forUsername: forWhom === "friend" ? String(friendUsername) : null,
          status: "pending",
        })
        .returning();
      order = inserted;
    }

    clearState(chatId);
    await bot.sendMessage(
      chatId,
      isPremium
        ? `🌟 <b>ПОКУПКА TELEGRAM PREMIUM</b> 🌟\n\n💎 Тариф: <b>${premiumLabel}</b>\n💰 Сума: <b>${amount} грн</b>\n🕒 Час покупки: <b>${purchaseTime}</b>\n📋 Замовлення: <b>#${order.id}</b>\n\n✅ Чек отримано!\n⏳ Очікуйте підтвердження адміністратора.`
        : `🌟 <b>ЧЕК УСПІШНО ОТРИМАНО</b> 🌟\n\n⭐ Покупка: <b>${stars} Telegram Stars</b>\n💰 Сума: <b>${amount} грн</b>\n🕒 Час покупки: <b>${purchaseTime}</b>\n📋 Замовлення: <b>#${order.id}</b>\n\n⏳ Очікуйте підтвердження адміністратора.`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );

    const payLabel = paymentMethod === "privat" ? "🍎 ПриватБанк" : "🐱 МоноБанк";
    const forLabel = forWhom === "friend" ? `другу @${friendUsername}` : "собі";
    const adminText =
      `${isPremium ? "💎" : "⭐"} <b>НОВЕ ЗАМОВЛЕННЯ #${order.id}</b>\n\n` +
      `👤 Від: @${msg.from?.username ?? msg.from?.first_name} (ID: <code>${msg.from?.id}</code>)\n` +
      (isPremium ? `🌟 Покупка: <b>Telegram Premium</b>\n📅 Тариф: <b>${premiumLabel}</b>\n` : `⭐ Зірок: <b>${stars}</b>\n`) +
      `💰 Сума: ${amount} грн\n` +
      `💳 Оплата: ${payLabel}\n` +
      `🎯 Для: ${forLabel}\n` +
      `🕒 Час: ${purchaseTime}`;

    for (const adminId of ADMIN_IDS) {
      try {
        await bot.sendPhoto(adminId, fileId, {
          caption: adminText,
          parse_mode: "HTML",
          reply_markup: orderActionsKeyboard(order.id),
        });
      } catch (e) {
        logger.warn({ e }, "Failed to send receipt to admin");
      }
    }
    return;
  }

  // ── Admin state input ──────────────────────────────────────────────────────
  if (isAdmin(chatId) && state.step.startsWith("admin_")) {
    await handleAdminStateInput(chatId, text, state);
    return;
  }

  // ── User state: custom stars amount ───────────────────────────────────────
  if (state.step === "custom_stars") {
    const parsed = parseInt(text, 10);
    if (isNaN(parsed) || parsed < 50) {
      await bot.sendMessage(chatId, "❌ Мінімальна кількість — 50 зірок. Введіть число:");
      return;
    }
    const { forWhom, friendUsername } = state.data as { forWhom: string; friendUsername?: string };
    const rate = parseFloat(await getSetting("starsRate"));
    const amount = starsPrice(parsed, rate);
    const user = await ensureUser(msg);
    const balance = Math.floor(Number(user.balance));
    if (balance > 0) {
      setState(chatId, "choose_bonus_order", { baseStars: parsed, forWhom, friendUsername, amount });
      await bot.sendMessage(
        chatId,
        `⭐ <b>${parsed} Stars</b> — <b>${amount} грн</b>\n\n🎁 У вас є <b>${balance} бонусних Stars</b>. Додати їх до цього замовлення?`,
        {
          parse_mode: "HTML",
          reply_markup: bonusOrderKeyboard(parsed, forWhom, friendUsername ?? "", balance),
        },
      );
    } else {
      await sendStarsPaymentOptions(chatId, parsed, forWhom, friendUsername ?? "", amount);
    }
    return;
  }

  if (state.step === "enter_friend_username") {
    const username = text.replace("@", "");
    const rate = parseFloat(await getSetting("starsRate"));
    setState(chatId, "select_stars", { forWhom: "friend", friendUsername: username });
    await bot.sendMessage(chatId, `⭐ Оберіть кількість зірок для @${username}:`, {
      reply_markup: starsAmountsKeyboard(rate, "friend", username),
    });
    return;
  }

  // ── Calculator: user typed a stars amount ─────────────────────────────────
  if (state.step === "calc_input") {
    const rawValue = text.replace(/\s/g, "").replace(",", ".");
    const mode = String((state.data as any).mode ?? "stars_to_uah");
    const parsed = mode === "stars_to_uah" ? parseInt(rawValue, 10) : parseFloat(rawValue);
    if (isNaN(parsed) || parsed <= 0) {
      await bot.sendMessage(
        chatId,
        mode === "stars_to_uah"
          ? "❌ Введіть ціле число Stars, наприклад <b>150</b>:"
          : "❌ Введіть суму в гривнях, наприклад <b>100</b>:",
        {
        parse_mode: "HTML",
        },
      );
      return;
    }
    const rate = parseFloat(String((state.data as any).rate ?? await getSetting("starsRate")));
    if (mode === "stars_to_uah") {
      const total = starsPrice(parsed, rate);
      await bot.sendMessage(
        chatId,
        `⭐ <b>${parsed} Stars</b> = <b>${total} грн</b>\n\n✏️ Введіть інше число або натисніть 🚪 Вийти:`,
        { parse_mode: "HTML", reply_markup: calculatorExitKeyboard() },
      );
    } else {
      const stars = Math.floor(parsed / rate);
      const usedUah = (stars * rate).toFixed(2);
      await bot.sendMessage(
        chatId,
        `💰 <b>${parsed.toFixed(2)} грн</b> = приблизно <b>${stars} Stars</b>\nВартість ${stars} Stars: <b>${usedUah} грн</b>\n\n✏️ Введіть іншу суму або натисніть 🚪 Вийти:`,
        { parse_mode: "HTML", reply_markup: calculatorExitKeyboard() },
      );
    }
    return;
  }

  if (state.step === "bonus_withdraw_amount") {
    const amount = parseInt(text.replace(/\s/g, ""), 10);
    const user = await ensureUser(msg);
    const balance = Math.floor(Number(user.balance));
    if (!Number.isInteger(amount) || amount < 50) {
      await bot.sendMessage(chatId, "❌ Мінімальна сума для виведення — 50 ⭐️. Введіть ціле число:");
      return;
    }
    if (amount > balance) {
      await bot.sendMessage(chatId, `❌ Недостатньо бонусів. Ваш баланс: ${balance} ⭐️`);
      return;
    }

    const [withdrawal] = await db
      .insert(botBonusWithdrawalsTable)
      .values({ userId: user.id, stars: amount, status: "pending" })
      .returning();
    clearState(chatId);

    for (const adminId of ADMIN_IDS) {
      try {
        await bot.sendMessage(
          adminId,
          `🎁 <b>Заявка на виведення бонусів #${withdrawal.id}</b>\n\n` +
            `👤 Клієнт: ${escapeHtml([user.firstName, user.lastName].filter(Boolean).join(" "))}\n` +
            `🆔 ID: <code>${user.telegramId}</code>\n` +
            `⭐ Сума: <b>${amount} Stars</b>\n` +
            `💰 Баланс після виплати: ${balance - amount} ⭐️`,
          { parse_mode: "HTML", reply_markup: bonusWithdrawalAdminKeyboard(withdrawal.id) },
        );
      } catch (e) {
        logger.warn({ e, adminId }, "Failed to notify admin about bonus withdrawal");
      }
    }
    await bot.sendMessage(
      chatId,
      "✅ Заявку на виведення надіслано адміністратору. Очікуйте підтвердження.",
      { reply_markup: mainMenuKeyboard() },
    );
    return;
  }

  const customButton = (await getCustomButtons()).find((button) => button.label === text);
  if (customButton) {
    clearState(chatId);
    await bot.sendMessage(chatId, customButton.response, {
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  // ── Support message from user ──────────────────────────────────────────────
  if (state.step === "await_support_message") {
    clearState(chatId);
    const from = msg.from!;
    const tag = from.username ? `@${from.username}` : from.first_name;
    const adminText =
      `💬 <b>Звернення до підтримки</b>\n\n` +
      `👤 Від: ${tag} (ID: <code>${from.id}</code>)\n` +
      `📝 Повідомлення:\n${text}`;
    for (const adminId of ADMIN_IDS) {
      try {
        await bot.sendMessage(adminId, adminText, {
          parse_mode: "HTML",
          reply_markup: supportReplyKeyboard(chatId),
        });
      } catch (e) {
        logger.warn({ e }, "Failed to forward support message to admin");
      }
    }
    await bot.sendMessage(
      chatId,
      "✅ Ваше повідомлення надіслано адміністратору. Очікуйте відповіді.",
      { reply_markup: mainMenuKeyboard() }
    );
    return;
  }

  // ── Optional review photo ──────────────────────────────────────────────────
  if (state.step === "await_review_photo") {
    if (text === "❌ Скасувати") {
      clearState(chatId);
      await bot.sendMessage(chatId, "❌ Відгук скасовано.", { reply_markup: mainMenuKeyboard() });
      return;
    }
    const photoFileId = msg.photo?.[msg.photo.length - 1]?.file_id;
    if (!photoFileId && text !== "⏭ Пропустити фото") {
      await bot.sendMessage(
        chatId,
        "📸 Надішліть одне фото або натисніть <b>«Пропустити фото»</b>.",
        { parse_mode: "HTML", reply_markup: reviewPhotoKeyboard() },
      );
      return;
    }
    const { rating, orderId } = state.data as { rating: number; orderId: number };
    setState(chatId, "await_review_text", { rating, orderId, photoFileId: photoFileId ?? null });
    await bot.sendMessage(
      chatId,
      photoFileId
        ? "✅ <b>Фото додано!</b>\n\n📝 Тепер напишіть кілька слів про покупку або пропустіть цей крок."
        : "📝 <b>Тепер додайте текст відгуку</b>\n\nНапишіть кілька слів про покупку або пропустіть цей крок.",
      { parse_mode: "HTML", reply_markup: reviewTextKeyboard() },
    );
    return;
  }

  // ── Optional review text ───────────────────────────────────────────────────
  if (state.step === "await_review_text") {
    if (text === "❌ Скасувати") {
      clearState(chatId);
      await bot.sendMessage(chatId, "❌ Відгук скасовано.", { reply_markup: mainMenuKeyboard() });
      return;
    }
    const reviewComment =
      text === "⏭ Пропустити текст" ? "Без текстового коментаря" : (msg.caption ?? text).trim();
    const reviewPhotoFileId = (state.data as { photoFileId?: string | null }).photoFileId ?? null;
    if (!reviewComment) {
      await bot.sendMessage(
        chatId,
        "📝 Напишіть текст або натисніть <b>«Пропустити текст»</b>.",
        { parse_mode: "HTML", reply_markup: reviewTextKeyboard() },
      );
      return;
    }
    if (!(await hasConfirmedOrder(chatId))) {
      clearState(chatId);
      await bot.sendMessage(chatId, "❌ Відгук доступний після підтвердженої покупки.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }

    const { rating, orderId } = state.data as { rating: number; orderId: number };
    const reviewContext = await getConfirmedOrderForUser(chatId, Number(orderId));
    if (!reviewContext) {
      clearState(chatId);
      await bot.sendMessage(chatId, "❌ Це замовлення не знайдено або воно ще не підтверджене.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }

    const alreadyReviewed = await db
      .select({ id: botReviewsTable.id })
      .from(botReviewsTable)
      .where(eq(botReviewsTable.orderId, Number(orderId)))
      .limit(1);
    if (alreadyReviewed.length > 0) {
      clearState(chatId);
      await bot.sendMessage(chatId, "ℹ️ Відгук за це замовлення вже залишено.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }

    clearState(chatId);

    const [savedReview] = await db
      .insert(botReviewsTable)
      .values({
        orderId: reviewContext.order.id,
        userId: reviewContext.user.id,
        rating,
        comment: reviewComment,
        photoFileId: reviewPhotoFileId,
        status: "pending",
        bonusStars: 0,
      })
      .onConflictDoNothing({ target: botReviewsTable.orderId })
      .returning();

    if (!savedReview) {
      await bot.sendMessage(chatId, "ℹ️ Відгук за це замовлення вже залишено.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }

    const totalPurchasedStars = await getPurchasedStarsTotal(reviewContext.user.id);
    const currentOrderStars = Number(reviewContext.order.stars ?? 0);

    const from = msg.from!;
    const clientName = [reviewContext.user.firstName, reviewContext.user.lastName]
      .filter(Boolean)
      .join(" ");
    const ratingStars = "⭐️".repeat(rating);
    const reviewDate = new Date().toLocaleDateString("uk-UA", {
      timeZone: "Europe/Kyiv",
    });
    const reviewText =
      `🆕 <b>НОВИЙ ВІДГУК НА ПЕРЕВІРКУ #${savedReview.id}</b>\n\n` +
      `╭📊 <b>Замовлення #${reviewContext.order.id}</b>\n` +
      `├🆔 Клієнт: ${escapeHtml(clientName || from.first_name)}\n` +
      `├📝 Коментар: ${escapeHtml(reviewComment)}\n` +
      `├📅 Дата: ${reviewDate}\n` +
      `├🌟 Оцінка: ${ratingStars}\n` +
      `├🛒 Куплено: ${currentOrderStars} ⭐️\n` +
      `╰📚 Всього куплено: ${totalPurchasedStars} ⭐️`;

    for (const adminId of ADMIN_IDS) {
      try {
        if (reviewPhotoFileId) {
          await bot.sendPhoto(adminId, reviewPhotoFileId, {
            caption: reviewText,
            parse_mode: "HTML",
            reply_markup: reviewModerationKeyboard(savedReview.id),
          });
        } else {
          await bot.sendMessage(adminId, reviewText, {
            parse_mode: "HTML",
            reply_markup: reviewModerationKeyboard(savedReview.id),
          });
        }
      } catch (e) {
        logger.warn({ e, adminId }, "Failed to send review for moderation");
      }
    }

    await bot.sendMessage(
      chatId,
      "✅ <b>Відгук надіслано на перевірку!</b>\n\nПісля схвалення адміністратора він з’явиться в каналі, а вам буде нараховано <b>+1 ⭐️</b>.",
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );
    return;
  }

  // ── Cancel ─────────────────────────────────────────────────────────────────
  if (text === "❌ Скасувати") {
    clearState(chatId);
    await bot.sendMessage(chatId, "❌ Скасовано.", { reply_markup: mainMenuKeyboard() });
    return;
  }

  // ── Main menu buttons ──────────────────────────────────────────────────────
  if (text === "⭐ Купити Stars") {
    clearState(chatId);
    await bot.sendMessage(
      chatId,
      "⭐ <b>КУПІВЛЯ TELEGRAM STARS</b>\n\n✨ Швидке поповнення від <b>50 Stars</b>\n🎁 Можна купити собі або подарувати другу\n💳 Оплата через український банк\n🔎 Кожен чек перевіряє адміністратор\n\n👇 <b>Для кого оформлюємо Stars?</b>",
      { parse_mode: "HTML", reply_markup: forWhomKeyboard() },
    );
    return;
  }

  if (text === "💎 Telegram Premium") {
    clearState(chatId);
    const [p1, p3, p6, p12] = await Promise.all([
      getSetting("premiumPrice1"),
      getSetting("premiumPrice3"),
      getSetting("premiumPrice6"),
      getSetting("premiumPrice12"),
    ]);
    const hasAny =
      parseFloat(p1) > 0 || parseFloat(p3) > 0 || parseFloat(p6) > 0 || parseFloat(p12) > 0;
    if (!hasAny) {
      await bot.sendMessage(
        chatId,
        "💎 <b>Telegram Premium</b>\n\nЦіни ще не налаштовані. Зверніться до адміністратора.",
        { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
      );
      return;
    }
    await bot.sendMessage(
      chatId,
      "💎 <b>TELEGRAM PREMIUM</b>\n\n🚀 Швидше завантаження та більші файли\n✨ Ексклюзивні реакції, стікери й оформлення\n🎙 Розшифровка голосових повідомлень\n⭐ Підтримка улюблених каналів\n\n👇 <b>Оберіть термін підписки:</b>",
      { parse_mode: "HTML", reply_markup: premiumKeyboard(p1, p3, p6, p12) }
    );
    return;
  }

  if (text === "📊 Калькулятор") {
    clearState(chatId);
    await bot.sendMessage(
      chatId,
      "📊 <b>РОЗУМНИЙ КАЛЬКУЛЯТОР</b>\n\nДізнайтеся точну вартість покупки за кілька секунд.\n\n⭐ <b>Stars → гривні</b> — скільки коштує потрібна кількість\n💰 <b>Гривні → Stars</b> — скільки Stars можна придбати\n\n👇 Оберіть напрямок:",
      { parse_mode: "HTML", reply_markup: calculatorModeKeyboard() },
    );
    return;
  }

  if (text === "💬 Відгуки") {
    clearState(chatId);
    const configuredLink = await getSetting("reviewLink");
    const channelId = await getSetting("reviewChannelId");
    const link = configuredLink || channelLink(channelId);
    await bot.sendMessage(
      chatId,
      link
        ? "💬 <b>ВІДГУКИ ПОКУПЦІВ</b>\n\n⭐ Тут зібрані реальні відгуки після підтверджених покупок.\n📸 Клієнти можуть додати фото та коментар.\n🎁 За схвалений відгук нараховується <b>+1 бонусна Star</b>.\n\n👇 Перегляньте, що кажуть наші покупці:"
        : "💬 Канал відгуків ще не налаштовано. Зверніться до адміністратора.",
      { parse_mode: "HTML", reply_markup: link ? reviewsKeyboard(link) : mainMenuKeyboard() }
    );
    return;
  }

  if (text === "🛎 Служба підтримки") {
    clearState(chatId);
    setState(chatId, "await_support_message", {});
    await bot.sendMessage(
      chatId,
      "🛎 <b>СЛУЖБА ПІДТРИМКИ</b>\n\nМи допоможемо з оплатою, замовленням, Stars або Premium.\n\n📝 Опишіть ситуацію одним повідомленням\n📋 Якщо питання про покупку — вкажіть номер замовлення\n🔐 Нікому не надсилайте пароль або код входу Telegram\n\n👇 Напишіть ваше питання:",
      { parse_mode: "HTML", reply_markup: cancelKeyboard() }
    );
    return;
  }

  if (text === "👤 Мій профіль") {
    const user = await ensureUser(msg);
    const orders = await db.select().from(botOrdersTable).where(eq(botOrdersTable.userId, user.id));
    const confirmed = orders.filter((o) => o.status === "confirmed").length;
    await bot.sendMessage(
      chatId,
      `🌟 <b>ВАШ ПРОФІЛЬ</b>\n\n🟢 Сервіс: <b>онлайн 24/7</b>\n🆔 Telegram ID: <code>${user.telegramId}</code>\n👤 Ім'я: <b>${user.firstName}</b>\n\n<b>ВАША АКТИВНІСТЬ</b>\n📦 Усього замовлень: <b>${orders.length}</b>\n✅ Успішних покупок: <b>${confirmed}</b>\n🎁 Бонусний баланс: <b>${user.balance} ⭐️</b>\n\n${Number(user.balance) >= 50 ? "🎉 <b>Вітаємо!</b> Вам уже доступне виведення бонусів." : `💫 До виведення бонусів залишилося: <b>${Math.max(0, 50 - Number(user.balance))} ⭐️</b>`}`,
      {
        parse_mode: "HTML",
        reply_markup: Number(user.balance) > 0 ? bonusProfileKeyboard(Number(user.balance)) : undefined,
      }
    );
    return;
  }

  if (text === "📦 Мої замовлення") {
    clearState(chatId);
    const user = await ensureUser(msg);
    const orders = await db
      .select()
      .from(botOrdersTable)
      .where(eq(botOrdersTable.userId, user.id))
      .orderBy(desc(botOrdersTable.createdAt))
      .limit(10);

    const statusLabels: Record<string, string> = {
      pending: "⏳ Очікує перевірки",
      confirmed: "✅ Підтверджено",
      rejected: "❌ Відхилено",
    };
    const orderLines = orders.map((order) => {
      const product =
        order.type === "premium"
          ? `💎 ${escapeHtml(order.adminNote || "Telegram Premium")}`
          : `⭐ ${Number(order.stars ?? 0)} Stars`;
      const recipient = order.forUsername ? ` · для @${escapeHtml(order.forUsername)}` : "";
      const date = order.createdAt.toLocaleString("uk-UA", {
        timeZone: "Europe/Kyiv",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      return (
        `<b>#${order.id}</b> ${product}${recipient}\n` +
        `${statusLabels[order.status] ?? "ℹ️ " + escapeHtml(order.status)} · ${date}\n` +
        `💰 ${Number(order.amount).toFixed(2)} грн`
      );
    });

    await bot.sendMessage(
      chatId,
      orders.length
        ? `📦 <b>ВАШІ ОСТАННІ ЗАМОВЛЕННЯ</b>\n\n${orderLines.join("\n\n")}\n\nПоказано до 10 останніх замовлень.`
        : "📦 У вас поки немає замовлень. Оформіть покупку — і її статус з’явиться тут.",
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );
    return;
  }

  if (text === "🦊 Продати Stars") {
    const rate = parseFloat(await getSetting("sellRate"));
    await bot.sendMessage(
      chatId,
      `🦊 <b>ПРОДАТИ TELEGRAM STARS</b>\n\n💰 Поточний курс викупу: <b>${rate} грн за 1 Star</b>\n🧮 100 Stars = <b>${(rate * 100).toFixed(2)} грн</b>\n⚡ Заявку перевіряє адміністратор\n🏦 Виплата надходить на узгоджену банківську картку\n\nЩоб оформити продаж, відкрийте <b>«🛎 Служба підтримки»</b> і напишіть кількість Stars.`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
    );
    return;
  }

  if (text === "🏆 Лідерборд покупців") {
    const [users, orders] = await Promise.all([
      db.select().from(botUsersTable),
      db.select().from(botOrdersTable),
    ]);
    const confirmed = orders.filter((order) => order.status === "confirmed");
    const ranking = users
      .filter((user) => !user.isLeaderboardHidden)
      .map((user) => {
        const purchases = confirmed.filter((order) => order.userId === user.id);
        const spent = purchases.reduce((sum, order) => sum + parseFloat(String(order.amount)), 0);
        const stars = purchases.reduce((sum, order) => sum + (order.type === "stars" ? order.stars ?? 0 : 0), 0);
        return { name: user.firstName, username: user.username, purchases: purchases.length, spent, stars };
      })
      .filter((item) => item.purchases > 0)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 10);
    const lines = ranking.length
      ? ranking.map((item, index) => `${index === 0 ? "👑" : `${index + 1}.`} <b>${escapeHtml(item.name)}</b>${item.username ? ` @${escapeHtml(item.username)}` : ""}\n   💳 ${item.purchases} покупок · ⭐ ${item.stars} Stars · 💰 ${item.spent.toFixed(2)} грн`).join("\n\n")
      : "Поки що немає підтверджених покупок. Станьте першим учасником!";
    await bot.sendMessage(
      chatId,
      `🏆 <b>ЛІДЕРБОРД ПОКУПЦІВ</b>\n\n🎁 Більше підтверджених покупок — вищий ранг і більше нагород.\n\n${lines}\n\n✨ Ваші бонуси та ранг доступні в розділі «👤 Мій профіль».`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );
    return;
  }

  // ── Admin menu buttons ─────────────────────────────────────────────────────
  if (!isAdmin(chatId)) return;

  if (text === "🏠 Головне меню") {
    clearState(chatId);
    await bot.sendMessage(chatId, "🏠 Головне меню", { reply_markup: mainMenuKeyboard() });
    return;
  }

  if (text === "📊 Статистика") {
    const users = await db.select().from(botUsersTable);
    const orders = await db.select().from(botOrdersTable);
    const pending = orders.filter((o) => o.status === "pending").length;
    const confirmed = orders.filter((o) => o.status === "confirmed").length;
    const revenue = orders
      .filter((o) => o.status === "confirmed")
      .reduce((acc, o) => acc + parseFloat(String(o.amount)), 0);
    await bot.sendMessage(
      chatId,
      `📊 <b>Статистика</b>\n\n👥 Користувачів: ${users.length}\n📦 Всього замовлень: ${orders.length}\n⏳ Очікують: ${pending}\n✅ Підтверджено: ${confirmed}\n💰 Виручка: ${revenue.toFixed(2)} грн`,
      { parse_mode: "HTML", reply_markup: adminMenuKeyboard(chatId) }
    );
    return;
  }

  if (text === "⭐ Змінити курс зірок") {
    setState(chatId, "admin_set_stars_rate", {});
    const current = await getSetting("starsRate");
    await bot.sendMessage(
      chatId,
      `⭐ Поточний курс: ${current} грн/зірка\n\nВведіть новий курс (наприклад: 0.58):`,
      { reply_markup: cancelKeyboard() }
    );
    return;
  }

  if (text === "🦊 Змінити курс скупки") {
    setState(chatId, "admin_set_sell_rate", {});
    const current = await getSetting("sellRate");
    await bot.sendMessage(chatId, `🦊 Поточний курс скупки: ${current} грн/зірка\n\nВведіть новий курс:`, {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "🐱 Змінити карту MonoBank") {
    setState(chatId, "admin_set_mono_card", {});
    const current = await getSetting("monoCard");
    await bot.sendMessage(
      chatId,
      `🐱 Поточна карта MonoBank: ${current || "не налаштована"}\n\nВведіть новий номер картки:`,
      { reply_markup: cancelKeyboard() }
    );
    return;
  }
  if (text === "🐱 Автоперевірка Mono") {
    const current = (await getSetting("monoAutoCheck")) === "1";
    const nextValue = current ? "0" : "1";
    await setSetting("monoAutoCheck", nextValue);
    const hasToken = Boolean(process.env.MONOBANK_TOKEN?.trim());
    await bot.sendMessage(
      chatId,
      nextValue === "1"
        ? `🐱 Автоперевірку оплат MonoBank <b>УВІМКНЕНО 🟢</b>\n\n` +
            (hasToken
              ? `✅ Токен <code>MONOBANK_TOKEN</code> підключено. Бот перевірятиме нові надходження кожні 65 секунд.`
              : `⚠️ <b>Увага:</b> змінна <code>MONOBANK_TOKEN</code> не задана в налаштуваннях сервера (Render)! Додайте її, щоб перевірка запрацювала.`)
        : `🐱 Автоперевірку оплат MonoBank <b>ВИМКНЕНО 🔴</b>\n\nУсі замовлення підтверджуються вручну.`,
      { parse_mode: "HTML", reply_markup: adminMenuKeyboard(chatId) }
    );
    return;
  }

  if (text === "🍎 Змінити карту ПриватБанку") {
    setState(chatId, "admin_set_privat_card", {});
    const current = await getSetting("privatCard");
    await bot.sendMessage(
      chatId,
      `🍎 Поточна карта ПриватБанк: ${current || "не налаштована"}\n\nВведіть новий номер картки:`,
      { reply_markup: cancelKeyboard() }
    );
    return;
  }

  if (text === "🏦 Змінити карту АБанку") {
    setState(chatId, "admin_set_abank_card", {});
    const current = await getSetting("abankCard");
    await bot.sendMessage(
      chatId,
      `🏦 Поточна карта АБанк: ${current || "не налаштована"}\n\nВведіть новий номер картки (або надішліть <b>-</b> щоб прибрати кнопку):`,
      { parse_mode: "HTML", reply_markup: cancelKeyboard() }
    );
    return;
  }

  if (text === "📢 Канал відгуків") {
    setState(chatId, "admin_set_review_channel", {});
    const currentId = await getSetting("reviewChannelId");
    const currentLink = await getSetting("reviewLink");
    await bot.sendMessage(
      chatId,
      `📢 <b>Канал відгуків</b>\n\nПоточний канал для публікації: <code>${currentId || "не налаштовано"}</code>\nПоточне посилання для кнопки: ${currentLink || "не налаштовано"}\n\nВведіть username каналу (наприклад: @myreviews) або числовий ID каналу.\n\n<i>Бот повинен бути адміністратором каналу!</i>`,
      { parse_mode: "HTML", reply_markup: cancelKeyboard() }
    );
    return;
  }
  if (text === "🔒 Канали підписки") {
    setState(chatId, "admin_set_required_channels", {});
    const current = await getSetting("requiredChannels");
    await bot.sendMessage(
      chatId,
      `🔒 <b>Канали обов'язкової підписки</b>\n\n` +
        `Поточний список:\n<code>${escapeHtml(current || "вимкнено")}</code>\n\n` +
        `Надішліть 1–3 канали, кожен з нового рядка:\n` +
        `<code>@channel1</code>\n` +
        `<code>-1001234567890 | https://t.me</code>\n\n` +
        `Або надішліть <b>-</b>, щоб вимкнути перевірку.\n` +
        `<i>Бот має бути адміном у кожному каналі.</i>`,
      { parse_mode: "HTML", reply_markup: cancelKeyboard() },
    );
    return;
  }

  if (text === "💎 Ціни Premium") {
    setState(chatId, "admin_premium_price_1", {});
    const [p1, p3, p6, p12] = await Promise.all([
      getSetting("premiumPrice1"),
      getSetting("premiumPrice3"),
      getSetting("premiumPrice6"),
      getSetting("premiumPrice12"),
    ]);
    await bot.sendMessage(
      chatId,
      `💎 <b>Ціни Telegram Premium</b>\n\nПоточні ціни:\n1 місяць: ${p1} грн\n3 місяці: ${p3} грн\n6 місяців: ${p6} грн\n12 місяців: ${p12} грн\n\nВведіть нову ціну за <b>1 місяць</b> (грн):`,
      { parse_mode: "HTML", reply_markup: cancelKeyboard() }
    );
    return;
  }

  if (text === "📨 Зробити розсилку") {
    setState(chatId, "admin_broadcast", {});
    await bot.sendMessage(chatId, "📨 Введіть текст розсилки:", { reply_markup: cancelKeyboard() });
    return;
  }

  if (text === "🚫 Заблокувати користувача") {
    setState(chatId, "admin_block_user", {});
    await bot.sendMessage(chatId, "🚫 Введіть Telegram ID або @username користувача:", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "✅ Розблокувати користувача") {
    setState(chatId, "admin_unblock_user", {});
    await bot.sendMessage(chatId, "✅ Введіть Telegram ID або @username користувача:", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "💰 Додати баланс") {
    setState(chatId, "admin_add_balance_id", {});
    await bot.sendMessage(chatId, "💰 Введіть Telegram ID користувача:", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "📋 Експорт користувачів") {
    const users = await db.select().from(botUsersTable);
    const lines = users.map(
      (u) => `${u.telegramId}|@${u.username ?? ""}|${u.firstName}|${u.balance}|${u.isBlocked}`
    );
    const csv = "telegramId|username|firstName|balance|isBlocked\n" + lines.join("\n");
    await bot.sendDocument(chatId, Buffer.from(csv), {}, { filename: "users.csv", contentType: "text/csv" });
    return;
  }

  if (text === "🔄 Перезапустити бота") {
    await bot.sendMessage(chatId, "🔄 Бот перезапускається...", { reply_markup: adminMenuKeyboard(chatId) });
    setTimeout(() => process.exit(0), 1000);
    return;
}
}

// ─── Admin state input handler ────────────────────────────────────────────────
async function handleAdminStateInput(chatId: number, text: string, state: UserState) {
  if (text === "❌ Скасувати") {
    clearState(chatId);
    await bot.sendMessage(chatId, "❌ Скасовано.", { reply_markup: adminMenuKeyboard(chatId) });
    return;
  }
  switch (state.step) {
    case "admin_set_stars_rate": {
      const val = parseFloat(text);
      if (isNaN(val) || val <= 0) {
        await bot.sendMessage(chatId, "❌ Невірний формат. Введіть число (наприклад: 0.58):");
        return;
      }
      await setSetting("starsRate", String(val));
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Курс зірок встановлено: ${val} грн/зірка`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_set_sell_rate": {
      const val = parseFloat(text);
      if (isNaN(val) || val <= 0) {
        await bot.sendMessage(chatId, "❌ Невірний формат:");
        return;
      }
      await setSetting("sellRate", String(val));
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Курс скупки встановлено: ${val} грн/зірка`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_set_mono_card": {
      await setSetting("monoCard", text);
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Карта MonoBank збережена: ${text}`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_set_privat_card": {
      await setSetting("privatCard", text);
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Карта ПриватБанк збережена: ${text}`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_set_abank_card": {
      const val = text === "-" ? "" : text;
      await setSetting("abankCard", val);
      clearState(chatId);
      await bot.sendMessage(
        chatId,
        val ? `✅ Карта АБанк збережена: ${val}` : `✅ Кнопку АБанк прибрано.`,
        { reply_markup: adminMenuKeyboard(chatId) }
      );
      break;
    }
    case "admin_set_review_channel": {
      await setSetting("reviewChannelId", text);
      // Also auto-set reviewLink if channel is @username
      if (text.startsWith("@")) {
        await setSetting("reviewLink", `https://t.me/${text.slice(1)}`);
      }
      clearState(chatId);
      await bot.sendMessage(
        chatId,
        `✅ Канал відгуків збережено: <code>${text}</code>`,
        { parse_mode: "HTML", reply_markup: adminMenuKeyboard(chatId) }
      );
      break;
    }
        case "admin_set_required_channels": {
      const cleaned = text.trim() === "-" ? "" : text.trim();
      const parsed = parseRequiredChannels(cleaned);
      await setSetting("requiredChannels", cleaned);
      clearState(chatId);
      await bot.sendMessage(
        chatId,
        parsed.length > 0
          ? `✅ Збережено каналів підписки: <b>${parsed.length}</b>`
          : `✅ Обов'язкову підписку вимкнено.`,
        { parse_mode: "HTML", reply_markup: adminMenuKeyboard(chatId) },
      );
      break;
    }
  
    // Premium prices — ask one by one
    case "admin_premium_price_1": {
      const val = parseFloat(text);
      if (isNaN(val) || val < 0) {
        await bot.sendMessage(chatId, "❌ Невірна сума. Введіть ціну за 1 місяць:");
        return;
      }
      await setSetting("premiumPrice1", String(val));
      setState(chatId, "admin_premium_price_3", {});
      await bot.sendMessage(chatId, `✅ Збережено. Введіть ціну за <b>3 місяці</b> (грн):`, {
        parse_mode: "HTML",
        reply_markup: cancelKeyboard(),
      });
      break;
    }
    case "admin_premium_price_3": {
      const val = parseFloat(text);
      if (isNaN(val) || val < 0) {
        await bot.sendMessage(chatId, "❌ Невірна сума. Введіть ціну за 3 місяці:");
        return;
      }
      await setSetting("premiumPrice3", String(val));
      setState(chatId, "admin_premium_price_6", {});
      await bot.sendMessage(chatId, `✅ Збережено. Введіть ціну за <b>6 місяців</b> (грн):`, {
        parse_mode: "HTML",
        reply_markup: cancelKeyboard(),
      });
      break;
    }
    case "admin_premium_price_6": {
      const val = parseFloat(text);
      if (isNaN(val) || val < 0) {
        await bot.sendMessage(chatId, "❌ Невірна сума. Введіть ціну за 6 місяців:");
        return;
      }
      await setSetting("premiumPrice6", String(val));
      setState(chatId, "admin_premium_price_12", {});
      await bot.sendMessage(chatId, `✅ Збережено. Введіть ціну за <b>12 місяців</b> (грн):`, {
        parse_mode: "HTML",
        reply_markup: cancelKeyboard(),
      });
      break;
    }
    case "admin_premium_price_12": {
      const val = parseFloat(text);
      if (isNaN(val) || val < 0) {
        await bot.sendMessage(chatId, "❌ Невірна сума. Введіть ціну за 12 місяців:");
        return;
      }
      await setSetting("premiumPrice12", String(val));
      clearState(chatId);
      const [p1, p3, p6, p12] = await Promise.all([
        getSetting("premiumPrice1"),
        getSetting("premiumPrice3"),
        getSetting("premiumPrice6"),
        getSetting("premiumPrice12"),
      ]);
      await bot.sendMessage(
        chatId,
        `✅ <b>Ціни Premium збережено:</b>\n1 місяць: ${p1} грн\n3 місяці: ${p3} грн\n6 місяців: ${p6} грн\n12 місяців: ${p12} грн`,
        { parse_mode: "HTML", reply_markup: adminMenuKeyboard(chatId) }
      );
      break;
    }
    case "admin_reply_support": {
      const { targetChatId } = state.data as { targetChatId: number };
      if (!text.trim()) {
        await bot.sendMessage(chatId, "❌ Відповідь не може бути порожньою. Введіть текст:");
        return;
      }
      try {
        await bot.sendMessage(
          targetChatId,
          `💬 <b>Відповідь від адміністратора:</b>\n\n${text}`,
          { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
        );
        clearState(chatId);
        await bot.sendMessage(chatId, "✅ Відповідь надіслано користувачу.", {
          reply_markup: adminMenuKeyboard(chatId),
        });
      } catch (e) {
        clearState(chatId);
        await bot.sendMessage(chatId, "❌ Не вдалося надіслати відповідь (можливо, користувач заблокував бота).", {
          reply_markup: adminMenuKeyboard(chatId),
        });
      }
      break;
    }
    case "admin_broadcast": {
      const users = await db
        .select()
        .from(botUsersTable)
        .where(eq(botUsersTable.isBlocked, false));
      let sent = 0;
      let failed = 0;
      for (const user of users) {
        try {
          await bot.sendMessage(user.telegramId, text, { parse_mode: "HTML" });
          sent++;
        } catch {
          failed++;
        }
      }
      clearState(chatId);
      await bot.sendMessage(
        chatId,
        `📨 Розсилка завершена!\n✅ Надіслано: ${sent}\n❌ Помилок: ${failed}`,
        { reply_markup: adminMenuKeyboard(chatId) }
      );
      break;
    }
    case "admin_block_user": {
      const identifier = text.replace("@", "");
      const users = await db
        .select()
        .from(botUsersTable)
        .where(
          isNaN(Number(identifier))
            ? eq(botUsersTable.username, identifier)
            : eq(botUsersTable.telegramId, identifier)
        );
      if (users.length === 0) {
        await bot.sendMessage(chatId, "❌ Користувача не знайдено.");
        return;
      }
      await db.update(botUsersTable).set({ isBlocked: true }).where(eq(botUsersTable.id, users[0].id));
      clearState(Number(users[0].telegramId));
      clearState(chatId);
      await bot.sendMessage(chatId, `🚫 Користувача ${users[0].firstName} заблоковано.`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_unblock_user": {
      const identifier = text.replace("@", "");
      const users = await db
        .select()
        .from(botUsersTable)
        .where(
          isNaN(Number(identifier))
            ? eq(botUsersTable.username, identifier)
            : eq(botUsersTable.telegramId, identifier)
        );
      if (users.length === 0) {
        await bot.sendMessage(chatId, "❌ Користувача не знайдено.");
        return;
      }
      await db
        .update(botUsersTable)
        .set({ isBlocked: false })
        .where(eq(botUsersTable.id, users[0].id));
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Користувача ${users[0].firstName} розблоковано.`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
      break;
    }
    case "admin_add_balance_id": {
      const users = await db
        .select()
        .from(botUsersTable)
        .where(eq(botUsersTable.telegramId, text));
      if (users.length === 0) {
        await bot.sendMessage(chatId, "❌ Користувача не знайдено.");
        return;
      }
      setState(chatId, "admin_add_balance_amount", {
        userId: users[0].id,
        firstName: users[0].firstName,
      });
      await bot.sendMessage(
        chatId,
        `💰 Знайдено: ${users[0].firstName}\n\nВведіть суму для поповнення (грн):`
      );
      break;
    }
    case "admin_add_balance_amount": {
      const amount = parseFloat(text);
      if (isNaN(amount)) {
        await bot.sendMessage(chatId, "❌ Невірна сума:");
        return;
      }
      const { userId, firstName } = state.data as { userId: number; firstName: string };
      const [user] = await db.select().from(botUsersTable).where(eq(botUsersTable.id, userId));
      const newBalance = parseFloat(String(user.balance)) + amount;
      await db
        .update(botUsersTable)
        .set({ balance: String(newBalance) })
        .where(eq(botUsersTable.id, userId));
      clearState(chatId);
      await bot.sendMessage(
        chatId,
        `✅ Поповнено баланс ${firstName} на ${amount} грн.\nНовий баланс: ${newBalance} грн`,
        { reply_markup: adminMenuKeyboard(chatId) }
      );
      break;
    }
  }
}

// ─── Inline callback handler ──────────────────────────────────────────────────
bot.on("callback_query", async (query) => {
  try {
    await handleCallbackQuery(query);
  } catch (e) {
    logger.error({ e, chatId: query.message?.chat.id }, "Unhandled error in callback handler");
  }
});

async function handleCallbackQuery(query: TelegramBot.CallbackQuery) {
  const chatId = query.message?.chat.id;
  if (!chatId) return;
  const data = query.data ?? "";

  await bot.answerCallbackQuery(query.id);

  if (await isBlockedUser(chatId)) {
    await denyBlockedUser(chatId);
    return;
  }
  if (data === "check_sub") {
    if (!(await ensureChannelSubscription(chatId))) return;
    clearState(chatId);
    await bot.sendMessage(chatId, "✅ Підписку підтверджено!", {
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  if (!(await ensureChannelSubscription(chatId))) return;

  if (data.startsWith("calc_mode:")) {
    const mode = data.split(":")[1] as "stars_to_uah" | "uah_to_stars";
    if (mode !== "stars_to_uah" && mode !== "uah_to_stars") return;
    const rate = parseFloat(await getSetting("starsRate"));
    setState(chatId, "calc_input", { rate, mode });
    await bot.sendMessage(
      chatId,
      mode === "stars_to_uah"
        ? `⭐ Курс: <b>${rate} грн/Star</b>\n\nВведіть кількість Stars:`
        : `💰 Курс: <b>${rate} грн/Star</b>\n\nВведіть суму в гривнях:`,
      { parse_mode: "HTML", reply_markup: calculatorExitKeyboard() },
    );
    return;
  }

  if (data === "bonus_withdraw:start") {
    const user = await db
      .select()
      .from(botUsersTable)
      .where(eq(botUsersTable.telegramId, String(chatId)))
      .limit(1);
    const balance = Math.floor(Number(user[0]?.balance ?? 0));
    if (balance < 50) {
      await bot.sendMessage(chatId, "❌ Для виведення потрібно мінімум 50 ⭐️.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }
    setState(chatId, "bonus_withdraw_amount", {});
    await bot.sendMessage(
      chatId,
      `🎁 Введіть кількість бонусних Stars для виведення (від 50 до ${balance}):`,
      { reply_markup: cancelKeyboard() },
    );
    return;
  }

  if (data === "bonus_order:start") {
    clearState(chatId);
    await bot.sendMessage(chatId, "⭐ Оберіть кількість Stars для нового замовлення:", {
      reply_markup: forWhomKeyboard(),
    });
    return;
  }

  if (data.startsWith("bonus_order:skip:") || data.startsWith("bonus_order:use:")) {
    const parts = data.split(":");
    const shouldUseBonus = parts[1] === "use";
    const baseStars = parseInt(parts[2], 10);
    const forWhom = parts[3] ?? "self";
    const username = parts[4] ?? "";
    const [user] = await db
      .select()
      .from(botUsersTable)
      .where(eq(botUsersTable.telegramId, String(chatId)))
      .limit(1);
    if (!user || !Number.isInteger(baseStars) || baseStars <= 0) return;
    const availableBonus = Math.floor(Number(user.balance));
    const bonusStarsUsed = shouldUseBonus ? availableBonus : 0;
    const rate = parseFloat(await getSetting("starsRate"));
    const amount = starsPrice(baseStars, rate);
    await sendStarsPaymentOptions(
      chatId,
      baseStars + bonusStarsUsed,
      forWhom,
      username,
      amount,
      bonusStarsUsed,
    );
    return;
  }

  // ── buy_for:self | buy_for:friend ──────────────────────────────────────────
  if (data.startsWith("buy_for:")) {
    const forWhom = data.split(":")[1];
    if (forWhom === "friend") {
      setState(chatId, "enter_friend_username", { forWhom: "friend" });
      await bot.sendMessage(chatId, "🎁 Введіть @username друга:", { reply_markup: cancelKeyboard() });
    } else {
      const rate = parseFloat(await getSetting("starsRate"));
      setState(chatId, "select_stars", { forWhom: "self" });
      await bot.sendMessage(chatId, "⭐ Оберіть кількість зірок:", {
        reply_markup: starsAmountsKeyboard(rate, "self"),
      });
    }
    return;
  }

  // ── stars:50:self: ─────────────────────────────────────────────────────────
  if (data.startsWith("stars:")) {
    const parts = data.split(":");
    const amount = parts[1];
    const forWhom = parts[2];
    const username = parts[3] ?? "";

    if (amount === "custom") {
      setState(chatId, "custom_stars", { forWhom, friendUsername: username });
      await bot.sendMessage(chatId, "✨ Введіть кількість зірок (мінімум 50):", {
        reply_markup: cancelKeyboard(),
      });
      return;
    }

    const stars = parseInt(amount, 10);
    const rate = parseFloat(await getSetting("starsRate"));
    const price = starsPrice(stars, rate);
    const [user] = await db
      .select()
      .from(botUsersTable)
      .where(eq(botUsersTable.telegramId, String(chatId)))
      .limit(1);
    const balance = Math.floor(Number(user?.balance ?? 0));
    if (balance > 0) {
      setState(chatId, "choose_bonus_order", { baseStars: stars, forWhom, username, amount: price });
      await bot.sendMessage(
        chatId,
        `⭐ <b>${stars} Stars</b> — <b>${price} грн</b>\n\n🎁 У вас є <b>${balance} бонусних Stars</b>. Додати їх до цього замовлення?`,
        {
          parse_mode: "HTML",
          reply_markup: bonusOrderKeyboard(stars, forWhom, username, balance),
        },
      );
    } else {
      await sendStarsPaymentOptions(chatId, stars, forWhom, username, price);
    }
    return;
  }

  // ── pay:privat|mono:... ────────────────────────────────────────────────────
  if (data.startsWith("pay:")) {
    const parts = data.split(":");
    const method = parts[1];
    const stars = parseInt(parts[2], 10);
    const forWhom = parts[3];
    const friendUsername = parts[4] ?? "";

    const rate = parseFloat(await getSetting("starsRate"));
    const selectedPaymentState = await getState(chatId);
    const productType =
      selectedPaymentState.step === "select_payment"
        ? String(selectedPaymentState.data.productType ?? "stars")
        : "stars";
    const premiumLabel =
      selectedPaymentState.step === "select_payment"
        ? String(selectedPaymentState.data.premiumLabel ?? "")
        : "";
    const savedAmount =
      selectedPaymentState.step === "select_payment"
        ? Number(selectedPaymentState.data.amount)
        : NaN;
    const amount = Number.isFinite(savedAmount) ? savedAmount : starsPrice(stars, rate);
    const bonusStarsUsed =
      selectedPaymentState.step === "select_payment"
        ? Number(selectedPaymentState.data.bonusStarsUsed ?? 0)
        : 0;

    const cardKey =
      method === "privat" ? "privatCard" : method === "mono" ? "monoCard" : "abankCard";
    const methodLabel =
      method === "privat" ? "🍎 ПриватБанк" : method === "mono" ? "🐱 МоноБанк" : "🏦 АБанк";
    const [card, recipient] = await Promise.all([getSetting(cardKey), getSetting("paymentRecipient")]);

       const isMonoAuto = method === "mono" && (await getSetting("monoAutoCheck")) === "1";
    let preCreatedOrderId: number | undefined;
    let finalAmount: number | string = amount;
    if (isMonoAuto) {
      const baseGrn = Math.floor(Number(amount));
      const activeMono = await db
        .select({ amount: botOrdersTable.amount })
        .from(botOrdersTable)
        .where(
          and(
            eq(botOrdersTable.paymentMethod, "mono"),
            eq(botOrdersTable.status, "pending"),
            gte(botOrdersTable.createdAt, new Date(Date.now() - 40 * 60 * 1000)),
          ),
        );
      const usedKop = new Set(activeMono.map((o) => Math.round(parseFloat(String(o.amount)) * 100)));
      const free = Array.from({ length: 99 }, (_, i) => i + 1).filter((k) => !usedKop.has(baseGrn * 100 + k));
      const kop = free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * 99) + 1;
      finalAmount = (baseGrn + kop / 100).toFixed(2);
    }
    if (isMonoAuto) {
      const [dbUser] = await db
        .select()
        .from(botUsersTable)
        .where(eq(botUsersTable.telegramId, String(chatId)))
        .limit(1);

      if (dbUser) {
        const [createdOrder] = await db
          .insert(botOrdersTable)
          .values({
            userId: dbUser.id,
            type: productType === "premium" ? "premium" : "stars",
            stars: productType === "premium" ? null : stars,
            bonusStarsUsed: productType === "premium" ? 0 : bonusStarsUsed,
                        amount: String(finalAmount),
            paymentMethod: "mono",
            adminNote: productType === "premium" ? String(premiumLabel || "Telegram Premium") : null,
            forUsername: forWhom === "friend" ? friendUsername : null,
            status: "pending",
          })
          .returning();
        preCreatedOrderId = createdOrder?.id;
      }
    }

    setState(chatId, "await_receipt", {
      stars,
      forWhom,
      friendUsername,
      paymentMethod: method,
            amount: finalAmount,
      bonusStarsUsed,
      productType,
      premiumLabel,
      ...(preCreatedOrderId ? { existingOrderId: preCreatedOrderId } : {}),
    });

    const forLabel = forWhom === "friend" ? ` для @${friendUsername}` : "";
    const purchaseLabel =
      productType === "premium"
        ? `💎 <b>Telegram Premium — ${premiumLabel}</b>`
        : `⭐ <b>${stars} зірок${forLabel}</b>`;
    await bot.sendMessage(
      chatId,
      `✨ <b>ОПЛАТА ЗАМОВЛЕННЯ${preCreatedOrderId ? ` #${preCreatedOrderId}` : ""}</b> ✨\n\n` +
        `${purchaseLabel}\n` +
        `🏦 Банк: <b>${methodLabel}</b>\n` +
        (bonusStarsUsed > 0 ? `🎁 У тому числі бонусами: <b>${bonusStarsUsed} ⭐️</b>\n` : "") +
                `💰 Сума до сплати: <b>${finalAmount} грн</b>\n` +
        (preCreatedOrderId ? `⚠️ Перекажіть <b>рівно з копійками</b> — інакше автоперевірка не знайде платіж.\n\n` : `\n`) +
        `💳 Номер картки: <code>${card || "не налаштовано"}</code>\n` +
        `👤 Отримувач: <b>${recipient || "не налаштовано"}</b>\n\n` +
        (preCreatedOrderId
          ? `⚡ Після оплати натисніть <b>«🔄 Перевірити оплату»</b> нижче (або надішліть скріншот чека).`
          : `📸 Після оплати надішліть <b>скріншот/фото чека</b> у цей чат.`),
      {
        parse_mode: "HTML",
        reply_markup: preCreatedOrderId
          ? {
              inline_keyboard: [
                [{ text: "🔄 Перевірити оплату", callback_data: `check_mono_pay:${preCreatedOrderId}` }],
              ],
            }
          : cancelKeyboard(),
      }
    );
    return;
  }

  if (data.startsWith("check_mono_pay:")) {
    const orderId = parseInt(data.split(":")[1], 10);
    const [order] = await db
      .select()
      .from(botOrdersTable)
      .where(eq(botOrdersTable.id, orderId))
      .limit(1);

    if (!order) {
      await bot.sendMessage(chatId, "❌ Замовлення не знайдено.");
      return;
    }

    if (order.status === "confirmed") {
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Замовлення #${orderId} вже підтверджено!`, {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }

    await bot.sendMessage(chatId, "⏳ Перевіряємо надходження платежу в MonoBank...");
    const result = await checkMonobankPayments(true);

    if (result.confirmedOrderIds.includes(orderId)) {
      clearState(chatId);
      return;
    }

    await bot.sendMessage(
      chatId,
      result.rateLimited
        ? `⏳ Перевірка оновлюється раз на хвилину (обмеження банку).\n\nЗачекайте <b>30–60 секунд</b> і натисніть <b>«🔄 Перевірити оплату»</b> ще раз або надішліть скріншот чека.`
        : `❌ Платіж на суму <b>${order.amount} грн</b> поки не знайдено у виписці.\n\nПереконайтеся, що переказ виконано на точну суму, зачекайте 15–30 секунд і натисніть кнопку ще раз (або надішліть фото чека).`,
      {
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔄 Перевірити оплату", callback_data: `check_mono_pay:${orderId}` }],
          ],
        },
      },
    );
    return;
  } 

  // ── Review rating selected ─────────────────────────────────────────────────
  if (data.startsWith("review_rate:")) {
    const rating = parseInt(data.split(":")[1], 10);
    const reviewState = await getState(chatId);
    const orderId = Number(reviewState.data.orderId);
    if (
      rating < 1 ||
      rating > 5 ||
      reviewState.step !== "await_review_rating" ||
      !Number.isInteger(orderId) ||
      !(await getConfirmedOrderForUser(chatId, orderId))
    ) {
      await bot.sendMessage(chatId, "❌ Відгук доступний після підтвердженої покупки.", {
        reply_markup: mainMenuKeyboard(),
      });
      return;
    }
    setState(chatId, "await_review_photo", { rating, orderId });
    await bot.sendMessage(
      chatId,
      `${"⭐️".repeat(rating)} <b>Оцінка: ${rating}/5</b>\n\n` +
        "📸 <b>Крок 1 із 2 — фото</b>\n" +
        "Додайте фото до відгуку або пропустіть цей крок.",
      { parse_mode: "HTML", reply_markup: reviewPhotoKeyboard() }
    );
    return;
  }
  if (data === "review_skip_photo" || data === "skip_photo" || data === "review_photo_skip") {
    const st = await getState(chatId);
    if (st.step !== "await_review_photo") {
      return;
    }
    setState(chatId, "await_review_text", { ...st.data, photoFileId: null });
    await bot.sendMessage(
      chatId,
      "📸 <b>Крок 2 із 2 — коментар</b>\n\nНапишіть ваш відгук текстом:",
      { parse_mode: "HTML", reply_markup: reviewTextKeyboard() },
    );
    return;
  }

  // ── Premium plan selected ──────────────────────────────────────────────────
  if (data.startsWith("premium:")) {
    const months = data.split(":")[1]; // "1" | "3" | "6" | "12"
    const priceKey = `premiumPrice${months}` as
      | "premiumPrice1"
      | "premiumPrice3"
      | "premiumPrice6"
      | "premiumPrice12";
    const priceUah = parseFloat(await getSetting(priceKey));
    const rate = parseFloat(await getSetting("starsRate"));
    const starsNeeded = rate > 0 ? Math.ceil(priceUah / rate) : 0;

    const labels: Record<string, string> = {
      "1": "1 місяць",
      "3": "3 місяці",
      "6": "6 місяців",
      "12": "12 місяців",
    };
    const label = labels[months] ?? `${months} міс.`;

    if (priceUah <= 0) {
      await bot.sendMessage(chatId, "❌ Ця опція ще не налаштована. Зверніться до адміністратора.");
      return;
    }

    setState(chatId, "select_payment", {
      stars: starsNeeded,
      forWhom: "self",
      friendUsername: "",
      amount: priceUah,
      productType: "premium",
      premiumLabel: label,
    });
    await bot.sendMessage(
      chatId,
      `🌟 <b>TELEGRAM PREMIUM</b> 🌟\n\n💎 Тариф: <b>${label}</b>\n💰 Вартість: <b>${priceUah} грн</b>\n⚡ Швидке та безпечне оформлення\n\n🏦 Оберіть спосіб оплати:`,
      { parse_mode: "HTML", reply_markup: paymentKeyboard(starsNeeded, "self", "", await getPaymentMethods()) }
    );
    return;
  }

  // ── Support reply (admin) ──────────────────────────────────────────────────
  if (data.startsWith("support_reply:")) {
    if (!isAdmin(chatId)) return;
    const targetChatId = parseInt(data.split(":")[1], 10);
    setState(chatId, "admin_reply_support", { targetChatId });
    await bot.sendMessage(chatId, "✉️ Введіть відповідь користувачу (обов'язково):", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (data.startsWith("bonus_withdraw:approve:") || data.startsWith("bonus_withdraw:reject:")) {
    if (!isAdmin(chatId)) {
      await bot.sendMessage(chatId, "⛔ Немає доступу.");
      return;
    }
    const parts = data.split(":");
    const withdrawalId = parseInt(parts[2], 10);
    const action = parts[1] === "approve" ? "approve" : "reject";
    const result = await processBonusWithdrawal(withdrawalId, action);
    if (result.kind === "not_found" || result.kind === "already_processed") {
      await bot.sendMessage(chatId, "ℹ️ Цю заявку вже опрацьовано або не знайдено.");
      return;
    }

    if (result.kind === "insufficient_balance") {
      await bot.sendMessage(
        result.user.telegramId,
        `❌ Заявку на виведення #${withdrawalId} відхилено: недостатньо бонусних Stars. Бонуси залишилися на балансі.`,
        { reply_markup: mainMenuKeyboard() },
      );
      await bot.sendMessage(chatId, "❌ На балансі користувача недостатньо Stars; заявку відхилено.");
      return;
    }

    if (result.kind === "paid") {
      await bot.sendMessage(
        result.user.telegramId,
        `✅ Заявку на виведення #${withdrawalId} підтверджено.\n⭐ Виведено: ${result.withdrawal.stars} Stars`,
        { reply_markup: mainMenuKeyboard() },
      );
      await bot.sendMessage(chatId, `✅ Заявку #${withdrawalId} підтверджено.`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
    } else {
      await bot.sendMessage(
        result.user.telegramId,
        `❌ Заявку на виведення #${withdrawalId} відхилено. Бонуси залишилися на балансі.`,
        { reply_markup: mainMenuKeyboard() },
      );
      await bot.sendMessage(chatId, `❌ Заявку #${withdrawalId} відхилено.`, {
        reply_markup: adminMenuKeyboard(chatId),
      });
    }
    return;
  }

  if (data.startsWith("review_approve:") || data.startsWith("review_reject:")) {
    if (!isAdmin(chatId)) {
      await bot.sendMessage(chatId, "⛔ Немає доступу.");
      return;
    }
    const reviewId = parseInt(data.split(":")[1], 10);
    const action = data.startsWith("review_approve:") ? "approve" : "reject";
    const result = await moderateReview(reviewId, action);
    const resultText = result.ok ? `✅ ${result.message}` : `⚠️ ${result.message}`;
    try {
      if (query.message && "photo" in query.message) {
        await bot.editMessageCaption(resultText, {
          chat_id: chatId,
          message_id: query.message.message_id,
        });
      } else {
        await bot.editMessageText(resultText, {
          chat_id: chatId,
          message_id: query.message?.message_id,
        });
      }
    } catch {
      await bot.sendMessage(chatId, resultText);
    }
    return;
  }

  // ── Admin confirm / reject order ───────────────────────────────────────────
  if (data.startsWith("admin_confirm:") || data.startsWith("admin_reject:")) {
    if (!isAdmin(chatId)) {
      await bot.sendMessage(chatId, "⛔ Немає доступу.");
      return;
    }
    const orderId = parseInt(data.split(":")[1], 10);
    const isConfirm = data.startsWith("admin_confirm:");
    const newStatus = isConfirm ? "confirmed" : "rejected";
    const [existingOrder] = await db
      .select()
      .from(botOrdersTable)
      .where(eq(botOrdersTable.id, orderId))
      .limit(1);
    if (!existingOrder) {
      await bot.sendMessage(chatId, "❌ Замовлення не знайдено.");
      return;
    }
    const wasAlreadyConfirmed = existingOrder.status === "confirmed";

    const [order] = await db
      .update(botOrdersTable)
      .set({ status: newStatus })
      .where(eq(botOrdersTable.id, orderId))
      .returning();

    if (!order) {
      await bot.sendMessage(chatId, "❌ Замовлення не знайдено.");
      return;
    }

    try {
      await bot.editMessageCaption(
        isConfirm
          ? `✅ Замовлення #${orderId} підтверджено`
          : `❌ Замовлення #${orderId} відхилено`,
        { chat_id: chatId, message_id: query.message?.message_id }
      );
    } catch {}

    const [user] = await db
      .select()
      .from(botUsersTable)
      .where(eq(botUsersTable.id, order.userId));
    if (user) {
      if (isConfirm && !wasAlreadyConfirmed && Number(order.bonusStarsUsed ?? 0) > 0) {
        const nextBalance = Math.max(
          0,
          Number(user.balance) - Number(order.bonusStarsUsed),
        );
        await db
          .update(botUsersTable)
          .set({ balance: String(nextBalance) })
          .where(eq(botUsersTable.id, user.id));
      }
      const confirmedAt = new Intl.DateTimeFormat("uk-UA", {
        timeZone: "Europe/Kyiv",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
      const userMsg = isConfirm
        ? order.type === "premium"
          ? `🎉 <b>ПОКУПКУ TELEGRAM PREMIUM ПІДТВЕРДЖЕНО!</b>\n\n💎 Тариф: <b>${order.adminNote || "Telegram Premium"}</b>\n💰 Сума: <b>${order.amount} грн</b>\n🕒 Час підтвердження: <b>${confirmedAt}</b>\n📋 Замовлення: <b>#${orderId}</b>\n\n✨ Дякуємо за покупку!`
          : `✅ <b>ОПЛАТУ ЗАМОВЛЕННЯ #${orderId} ПІДТВЕРДЖЕНО!</b>\n\n⭐ Кількість: <b>${order.stars} Stars</b>\n🕒 Час: <b>${confirmedAt}</b>${Number(order.bonusStarsUsed ?? 0) > 0 ? `\n🎁 Бонусами використано: <b>${order.bonusStarsUsed} ⭐️</b>` : ""}\n\n⏳ Зірки відправлено в чергу на автоматичне зарахування. Зазвичай це займає 10–60 секунд.`

        : `❌ Ваше замовлення #${orderId} відхилено.\n\nЯкщо є питання — зверніться до підтримки.`;
      try {
        await bot.sendMessage(user.telegramId, userMsg, { parse_mode: "HTML", reply_markup: mainMenuKeyboard() });
        // Ask for review after confirmed order
        if (isConfirm && !wasAlreadyConfirmed && order.type !== "stars") {
          const userId = Number(user.telegramId);
          setState(userId, "await_review_rating", { orderId });
          await bot.sendMessage(
            user.telegramId,
            `✨ Дякуємо за замовлення #${orderId}!\n\nБудь ласка, залиште відгук — за нього ви отримаєте <b>+1 ⭐️</b>:`,
            { parse_mode: "HTML", reply_markup: starsRatingKeyboard() }
          );
        }
      } catch {}
    }    if (isConfirm && order.type === "stars") {
      void dispatchStarsOrder(orderId);
    }


    await bot.sendMessage(
      chatId,
      isConfirm
        ? `✅ Замовлення #${orderId} підтверджено`
        : `❌ Замовлення #${orderId} відхилено`,
      { reply_markup: adminMenuKeyboard(chatId) }
    );
    return;
  }
   if (
    data.startsWith("admin_manual_check:") ||
    data.startsWith("admin_retry_stars:") ||
    data.startsWith("admin_manual_done:")
  ) {
    if (!isAdmin(chatId)) {
      await bot.sendMessage(chatId, "⛔ Немає доступу.");
      return;
    }
    const orderId = parseInt(data.split(":")[1], 10);
    const result = data.startsWith("admin_manual_check:")
      ? await startManualStarsCheck(orderId)
      : data.startsWith("admin_retry_stars:")
        ? await retryStarsOrder(orderId)
        : await markStarsOrderManualDone(orderId);

    await bot.sendMessage(chatId, result.message, { reply_markup: adminMenuKeyboard(chatId) });
    return;
  } 
}

// ─── Polling error handler ────────────────────────────────────────────────────
bot.on("polling_error", (err) => {
  const errorCode = (err as any).response?.body?.error_code;
  if (errorCode === 409) {
    logger.warn({ err }, "Telegram polling conflict; another bot instance may still be stopping");
  } else {
    logger.error({ err }, "Telegram polling error; retrying automatically");
  }
});

const shutdown = async (signal: string) => {
  logger.info({ signal }, "Stopping Telegram bot gracefully");
  try {
    if (!USE_WEBHOOK) await bot.stopPolling();
  } catch (e) {
    logger.warn({ e }, "Telegram polling was already stopped");
  } finally {
    process.exit(0);
  }
};

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
const AUTO_REVIEW_DELAY_MS = 1 * 60 * 1000;
const AUTO_REVIEW_LOOKBACK_MS = 60 * 60 * 1000;

function startAutoReviewPoller() {
  const run = async () => {
    try {
      const channelId = await getSetting("reviewChannelId");
      if (!channelId) return;

      const now = Date.now();
      const cutoff = new Date(now - AUTO_REVIEW_DELAY_MS);
      const minDate = new Date(now - AUTO_REVIEW_LOOKBACK_MS);

      const orders = await db
        .select()
        .from(botOrdersTable)
        .where(
          and(
            eq(botOrdersTable.status, "confirmed"),
            lt(botOrdersTable.createdAt, cutoff),
            gte(botOrdersTable.createdAt, minDate),
          ),
        );

      if (orders.length === 0) return;

      const me = await bot.getMe();
      const reviewChannelMarkup: TelegramBot.InlineKeyboardMarkup | undefined = me.username
        ? {
            inline_keyboard: [
              [{ text: "Перейти в бота", url: new URL(me.username, "https://t.me").toString() }],
            ],
          }
        : undefined;

      for (const order of orders) {
        const existing = await db
          .select({ id: botReviewsTable.id })
          .from(botReviewsTable)
          .where(eq(botReviewsTable.orderId, order.id))
          .limit(1);
        if (existing.length > 0) continue;

        const [user] = await db
          .select()
          .from(botUsersTable)
          .where(eq(botUsersTable.id, order.userId))
          .limit(1);
        if (!user) continue;

        const [autoReview] = await db
          .insert(botReviewsTable)
          .values({
            orderId: order.id,
            userId: user.id,
            rating: 5,
            comment: "Промовчав",
            photoFileId: null,
            status: "approved",
            bonusStars: 0,
            moderatedAt: new Date(),
          })
          .onConflictDoNothing({ target: botReviewsTable.orderId })
          .returning();

        if (!autoReview) continue;

        const tgId = Number(user.telegramId);
        const st = await getState(tgId);
        if (
          st.step.startsWith("await_review_") &&
          Number(st.data?.orderId) === order.id
        ) {
          clearState(tgId);
        }

        const totalPurchasedStars = await getPurchasedStarsTotal(user.id);
        const reviewDate = new Date().toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" });
        const clientName = [user.firstName, user.lastName].filter(Boolean).join(" ");
        const publicText =
          `╭📊 <b>Замовлення #${order.id}</b>\n` +
          `├🆔 Клієнт: ${escapeHtml(clientName)}\n` +
          `├📝 Коментар: Промовчав\n` +
          `├📅 Дата: ${reviewDate}\n` +
          `├🌟 Оцінка: ⭐️⭐️⭐️⭐️⭐️\n` +
          `├🛒 Куплено: ${Number(order.stars ?? 0)} ⭐️\n` +
          `╰📚 Всього куплено: ${totalPurchasedStars} ⭐️`;

        await bot.sendMessage(channelId, publicText, {
          parse_mode: "HTML",
          reply_markup: reviewChannelMarkup,
        });
      }
    } catch (e) {
      logger.warn({ e }, "Auto-review poller error");
    }
  };

  setInterval(() => void run(), 60 * 1000);
}

export async function configureTelegramDelivery(app: Express) {
    void startTonExpressPoller();
    void startMonobankPoller();
    startAutoReviewPoller();
  if (!USE_WEBHOOK) {
    logger.info(
      { botInstance: BOT_INSTANCE, adminCount: ADMIN_IDS.length },
      "Telegram bot started with polling",
    );
    return;
  }

  const domain = (process.env.REPLIT_DOMAINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .find(Boolean);
  if (!domain) {
    throw new Error("REPLIT_DOMAINS is required to configure Telegram webhook");
  }

  const basePath = BOT_INSTANCE === "second" ? "/api-second" : "/api";
  const webhookSecret = createHash("sha256")
    .update(`${TOKEN}:${BOT_INSTANCE}`)
    .digest("hex")
    .slice(0, 32);
  const webhookPath = `${basePath}/telegram/webhook/${webhookSecret}`;
  const webhookUrl = `https://${domain}${webhookPath}`;

  app.post(webhookPath, (req, res) => {
    try {
      bot.processUpdate(req.body);
      res.sendStatus(200);
    } catch (e) {
      logger.error({ e, botInstance: BOT_INSTANCE }, "Failed to process Telegram webhook update");
      res.sendStatus(500);
    }
  });

  await bot.setWebHook(webhookUrl, {
    allowed_updates: ["message", "callback_query"],
  });
  logger.info(
    { botInstance: BOT_INSTANCE, adminCount: ADMIN_IDS.length, webhookPath },
    "Telegram bot webhook configured",
  );
}
