import TelegramBot from "node-telegram-bot-api";
import { db } from "@workspace/db";
import { botUsersTable, botOrdersTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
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
} from "./keyboards";
import { getSetting, setSetting, getAllSettings, starsPrice } from "./settings";

const TOKEN = process.env["BOT_TOKEN"];
if (!TOKEN) throw new Error("BOT_TOKEN is required");

const ADMIN_IDS = (process.env["ADMIN_IDS"] ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const bot = new TelegramBot(TOKEN, { polling: true });

// ─── State machine ────────────────────────────────────────────────────────────
interface UserState {
  step: string;
  data: Record<string, unknown>;
}
const userStates = new Map<number, UserState>();

function setState(chatId: number, step: string, data: Record<string, unknown> = {}) {
  userStates.set(chatId, { step, data });
}

function getState(chatId: number): UserState {
  return userStates.get(chatId) ?? { step: "idle", data: {} };
}

function clearState(chatId: number) {
  userStates.delete(chatId);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function isAdmin(chatId: number): boolean {
  return ADMIN_IDS.includes(String(chatId));
}

async function ensureUser(msg: TelegramBot.Message) {
  const tg = msg.from!;
  const existing = await db
    .select()
    .from(botUsersTable)
    .where(eq(botUsersTable.telegramId, String(tg.id)))
    .limit(1);
  if (existing.length === 0) {
    await db.insert(botUsersTable).values({
      telegramId: String(tg.id),
      username: tg.username ?? null,
      firstName: tg.first_name,
      lastName: tg.last_name ?? null,
    });
  }
  return existing[0] ?? (await db.select().from(botUsersTable).where(eq(botUsersTable.telegramId, String(tg.id))).limit(1))[0];
}

async function notifyAdmins(text: string, orderId?: number) {
  for (const adminId of ADMIN_IDS) {
    try {
      await bot.sendMessage(
        adminId,
        text,
        orderId != null ? { parse_mode: "HTML", reply_markup: orderActionsKeyboard(orderId) } : { parse_mode: "HTML" }
      );
    } catch (e) {
      logger.warn({ e, adminId }, "Failed to notify admin");
    }
  }
}

// ─── /start ───────────────────────────────────────────────────────────────────
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  clearState(chatId);
  await ensureUser(msg);

  const name = msg.from?.first_name ?? "Друже";
  await bot.sendMessage(
    chatId,
    `👋 Вітаю, ${name}!\n\n🚀 Тут ти можеш швидко та безпечно придбати:\n⭐ Telegram Stars для подарунків\n💎 Telegram Premium підписку\n\n🚀 Обери потрібну категорію нижче!`,
    { reply_markup: mainMenuKeyboard() }
  );
});

// ─── Admin command ────────────────────────────────────────────────────────────
bot.onText(/\/admin/, async (msg) => {
  const chatId = msg.chat.id;
  if (!isAdmin(chatId)) {
    await bot.sendMessage(chatId, "⛔ Немає доступу.");
    return;
  }
  clearState(chatId);
  await bot.sendMessage(chatId, "🛡 Адмін-панель", { reply_markup: adminMenuKeyboard() });
});

// ─── Main message handler ─────────────────────────────────────────────────────
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text ?? "";
  const state = getState(chatId);

  // Handle photo receipt
  if (msg.photo && state.step === "await_receipt") {
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    const { stars, forWhom, friendUsername, paymentMethod, amount } = state.data as Record<string, string | number>;

    const user = await ensureUser(msg);
    const [order] = await db
      .insert(botOrdersTable)
      .values({
        userId: user.id,
        type: "stars",
        stars: Number(stars),
        amount: String(amount),
        paymentMethod: String(paymentMethod),
        receiptFileId: fileId,
        forUsername: forWhom === "friend" ? String(friendUsername) : null,
        status: "pending",
      })
      .returning();

    clearState(chatId);
    await bot.sendMessage(chatId, "✅ Чек отримано! Очікуйте підтвердження адміністратора.", {
      reply_markup: mainMenuKeyboard(),
    });

    // Forward to admins
    const payLabel = paymentMethod === "privat" ? "🍎 ПриватБанк" : "🐱 МоноБанк";
    const forLabel = forWhom === "friend" ? `другу @${friendUsername}` : "собі";
    const adminText =
      `📦 <b>Нове замовлення #${order.id}</b>\n` +
      `👤 Від: @${msg.from?.username ?? msg.from?.first_name} (ID: ${msg.from?.id})\n` +
      `⭐ Зірок: ${stars}\n` +
      `💰 Сума: ${amount} грн\n` +
      `💳 Оплата: ${payLabel}\n` +
      `🎯 Для: ${forLabel}`;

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

  // Admin state: custom input
  if (isAdmin(chatId) && state.step.startsWith("admin_")) {
    await handleAdminStateInput(chatId, text, state);
    return;
  }

  // State-based user input
  if (state.step === "custom_stars") {
    const parsed = parseInt(text, 10);
    if (isNaN(parsed) || parsed < 50) {
      await bot.sendMessage(chatId, "❌ Мінімальна кількість — 50 зірок. Введіть число:");
      return;
    }
    const { forWhom, friendUsername } = state.data as { forWhom: string; friendUsername?: string };
    const rate = parseFloat(await getSetting("starsRate"));
    const amount = starsPrice(parsed, rate);
    setState(chatId, "select_payment", { stars: parsed, forWhom, friendUsername, amount });
    await bot.sendMessage(
      chatId,
      `⭐ <b>${parsed} зірок</b> — <b>${amount} грн</b>\n\nОберіть зручний спосіб оплати:`,
      { parse_mode: "HTML", reply_markup: paymentKeyboard(parsed, forWhom, friendUsername) }
    );
    return;
  }

  if (state.step === "enter_friend_username") {
    const username = text.replace("@", "");
    const rate = parseFloat(await getSetting("starsRate"));
    setState(chatId, "select_stars", { forWhom: "friend", friendUsername: username });
    await bot.sendMessage(
      chatId,
      `⭐ Оберіть кількість зірок для @${username}:`,
      { reply_markup: starsAmountsKeyboard(rate, "friend", username) }
    );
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

  // ── Main menu buttons ──────────────────────────────────────────────────────
  if (text === "⭐ Купити Stars") {
    clearState(chatId);
    await bot.sendMessage(chatId, "⭐ Для кого купуємо Telegram Stars?", {
      reply_markup: forWhomKeyboard(),
    });
    return;
  }

  if (text === "💎 Telegram Premium") {
    clearState(chatId);
    const rate = parseFloat(await getSetting("starsRate"));
    const premiumPrice = Math.ceil(1000 * rate);
    await bot.sendMessage(
      chatId,
      `💎 <b>Telegram Premium</b>\n\n📋 Ціна: ~${premiumPrice} грн (1000 зірок)\n\nПочніть покупку через ⭐ Купити Stars та вкажіть 1000 зірок.`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
    );
    return;
  }

  if (text === "📊 Калькулятор") {
    const rate = parseFloat(await getSetting("starsRate"));
    const lines = [50, 100, 200, 500, 1000]
      .map((s) => `⭐ ${s} зірок = ${starsPrice(s, rate)} грн`)
      .join("\n");
    await bot.sendMessage(chatId, `📊 <b>Калькулятор Stars</b>\n\nКурс: ${rate} грн/зірка\n\n${lines}`, {
      parse_mode: "HTML",
      reply_markup: mainMenuKeyboard(),
    });
    return;
  }

  if (text === "💬 Відгуки") {
    const link = await getSetting("reviewLink");
    if (link) {
      await bot.sendMessage(chatId, "💬 Натисніть кнопку нижче, щоб перейти до відгуків:", {
        reply_markup: reviewsKeyboard(link),
      });
    } else {
      await bot.sendMessage(chatId, "💬 Канал відгуків ще не налаштовано. Зверніться до адміністратора.", {
        reply_markup: mainMenuKeyboard(),
      });
    }
    return;
  }

  if (text === "🛎 Служба підтримки") {
    clearState(chatId);
    setState(chatId, "await_support_message", {});
    await bot.sendMessage(chatId, "🛎 Напишіть ваше питання або повідомлення, і адміністратор відповість вам:", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "👤 Мій профіль") {
    const user = await ensureUser(msg);
    const orders = await db
      .select()
      .from(botOrdersTable)
      .where(eq(botOrdersTable.userId, user.id));
    const confirmed = orders.filter((o) => o.status === "confirmed").length;
    await bot.sendMessage(
      chatId,
      `👤 <b>Мій профіль</b>\n\n🆔 ID: ${user.telegramId}\n👤 Ім'я: ${user.firstName}\n💰 Баланс: ${user.balance} грн\n📦 Замовлень: ${orders.length} (підтверджено: ${confirmed})`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
    );
    return;
  }

  if (text === "🦊 Продати Stars") {
    const rate = parseFloat(await getSetting("sellRate"));
    await bot.sendMessage(
      chatId,
      `🦊 <b>Продати Stars</b>\n\nМи купуємо зірки за курсом <b>${rate} грн/зірка</b>.\n\nДля продажу зв'яжіться з адміністратором.`,
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() }
    );
    return;
  }

  if (text === "❌ Скасувати") {
    clearState(chatId);
    await bot.sendMessage(chatId, "❌ Скасовано.", { reply_markup: mainMenuKeyboard() });
    return;
  }

  // ── Admin menu buttons ────────────────────────────────────────────────────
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
      { parse_mode: "HTML", reply_markup: adminMenuKeyboard() }
    );
    return;
  }

  if (text === "⭐ Змінити курс зірок") {
    setState(chatId, "admin_set_stars_rate", {});
    const current = await getSetting("starsRate");
    await bot.sendMessage(chatId, `⭐ Поточний курс: ${current} грн/зірка\n\nВведіть новий курс (наприклад: 0.58):`, {
      reply_markup: cancelKeyboard(),
    });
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
    await bot.sendMessage(chatId, `🐱 Поточна карта MonoBank: ${current || "не налаштована"}\n\nВведіть новий номер картки:`, {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "🍎 Змінити карту ПриватБанку") {
    setState(chatId, "admin_set_privat_card", {});
    const current = await getSetting("privatCard");
    await bot.sendMessage(chatId, `🍎 Поточна карта ПриватБанк: ${current || "не налаштована"}\n\nВведіть новий номер картки:`, {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  if (text === "🔢 Змінити номер відгуку") {
    setState(chatId, "admin_set_review_link", {});
    const current = await getSetting("reviewLink");
    await bot.sendMessage(chatId, `🔢 Поточне посилання на відгуки: ${current || "не налаштовано"}\n\nВведіть нове посилання:`, {
      reply_markup: cancelKeyboard(),
    });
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
    await bot.sendMessage(chatId, "💰 Введіть Telegram ID користувача:", { reply_markup: cancelKeyboard() });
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
    await bot.sendMessage(chatId, "🔄 Бот перезапускається...", { reply_markup: adminMenuKeyboard() });
    setTimeout(() => process.exit(0), 1000);
    return;
  }
});

// ─── Admin state input handler ────────────────────────────────────────────────
async function handleAdminStateInput(chatId: number, text: string, state: UserState) {
  if (text === "❌ Скасувати") {
    clearState(chatId);
    await bot.sendMessage(chatId, "❌ Скасовано.", { reply_markup: adminMenuKeyboard() });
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
      await bot.sendMessage(chatId, `✅ Курс зірок встановлено: ${val} грн/зірка`, { reply_markup: adminMenuKeyboard() });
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
      await bot.sendMessage(chatId, `✅ Курс скупки встановлено: ${val} грн/зірка`, { reply_markup: adminMenuKeyboard() });
      break;
    }
    case "admin_set_mono_card": {
      await setSetting("monoCard", text);
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Карта MonoBank збережена: ${text}`, { reply_markup: adminMenuKeyboard() });
      break;
    }
    case "admin_set_privat_card": {
      await setSetting("privatCard", text);
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Карта ПриватБанк збережена: ${text}`, { reply_markup: adminMenuKeyboard() });
      break;
    }
    case "admin_set_review_link": {
      await setSetting("reviewLink", text);
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Посилання на відгуки збережено.`, { reply_markup: adminMenuKeyboard() });
      break;
    }
    case "admin_broadcast": {
      const users = await db.select().from(botUsersTable).where(eq(botUsersTable.isBlocked, false));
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
      await bot.sendMessage(chatId, `📨 Розсилка завершена!\n✅ Надіслано: ${sent}\n❌ Помилок: ${failed}`, {
        reply_markup: adminMenuKeyboard(),
      });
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
      clearState(chatId);
      await bot.sendMessage(chatId, `🚫 Користувача ${users[0].firstName} заблоковано.`, {
        reply_markup: adminMenuKeyboard(),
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
      await db.update(botUsersTable).set({ isBlocked: false }).where(eq(botUsersTable.id, users[0].id));
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Користувача ${users[0].firstName} розблоковано.`, {
        reply_markup: adminMenuKeyboard(),
      });
      break;
    }
    case "admin_add_balance_id": {
      const users = await db.select().from(botUsersTable).where(eq(botUsersTable.telegramId, text));
      if (users.length === 0) {
        await bot.sendMessage(chatId, "❌ Користувача не знайдено.");
        return;
      }
      setState(chatId, "admin_add_balance_amount", { userId: users[0].id, firstName: users[0].firstName });
      await bot.sendMessage(chatId, `💰 Знайдено: ${users[0].firstName}\n\nВведіть суму для поповнення (грн):`);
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
      await db.update(botUsersTable).set({ balance: String(newBalance) }).where(eq(botUsersTable.id, userId));
      clearState(chatId);
      await bot.sendMessage(chatId, `✅ Поповнено баланс ${firstName} на ${amount} грн.\nНовий баланс: ${newBalance} грн`, {
        reply_markup: adminMenuKeyboard(),
      });
      break;
    }
  }
}

// ─── Inline callback handler ──────────────────────────────────────────────────
bot.on("callback_query", async (query) => {
  const chatId = query.message?.chat.id;
  if (!chatId) return;
  const data = query.data ?? "";

  await bot.answerCallbackQuery(query.id);

  // buy_for:self or buy_for:friend
  if (data.startsWith("buy_for:")) {
    const forWhom = data.split(":")[1];
    if (forWhom === "friend") {
      setState(chatId, "enter_friend_username", { forWhom: "friend" });
      await bot.sendMessage(chatId, "🎁 Введіть @username друга:", { reply_markup: cancelKeyboard() });
    } else {
      const rate = parseFloat(await getSetting("starsRate"));
      setState(chatId, "select_stars", { forWhom: "self" });
      await bot.sendMessage(chatId, "⭐ Оберіть кількість зірок:", { reply_markup: starsAmountsKeyboard(rate, "self") });
    }
    return;
  }

  // stars:50:self: or stars:custom:friend:username
  if (data.startsWith("stars:")) {
    const parts = data.split(":");
    const amount = parts[1];
    const forWhom = parts[2];
    const username = parts[3] ?? "";

    if (amount === "custom") {
      setState(chatId, "custom_stars", { forWhom, friendUsername: username });
      await bot.sendMessage(chatId, "✨ Введіть кількість зірок (мінімум 50):", { reply_markup: cancelKeyboard() });
      return;
    }

    const stars = parseInt(amount, 10);
    const rate = parseFloat(await getSetting("starsRate"));
    const price = starsPrice(stars, rate);
    setState(chatId, "select_payment", { stars, forWhom, friendUsername: username, amount: price });
    await bot.sendMessage(chatId, `⭐ <b>${stars} зірок</b> — <b>${price} грн</b>\n\nОберіть зручний спосіб оплати:`, {
      parse_mode: "HTML",
      reply_markup: paymentKeyboard(stars, forWhom, username),
    });
    return;
  }

  // pay:privat:50:self: or pay:mono:...
  if (data.startsWith("pay:")) {
    const parts = data.split(":");
    const method = parts[1]; // privat | mono
    const stars = parseInt(parts[2], 10);
    const forWhom = parts[3];
    const friendUsername = parts[4] ?? "";

    const rate = parseFloat(await getSetting("starsRate"));
    const amount = starsPrice(stars, rate);

    const card = method === "privat" ? await getSetting("privatCard") : await getSetting("monoCard");
    const recipient = await getSetting("paymentRecipient");
    const methodLabel = method === "privat" ? "🍎 ПриватБанк" : "🐱 МоноБанк";

    setState(chatId, "await_receipt", { stars, forWhom, friendUsername, paymentMethod: method, amount });

    const forLabel = forWhom === "friend" ? ` для @${friendUsername}` : "";
    await bot.sendMessage(
      chatId,
      `💳 <b>Реквізити для оплати (${methodLabel})</b>\n\n` +
        `⭐ <b>${stars} зірок${forLabel}</b>\n` +
        `💰 Сума до сплати: <b>${amount} грн</b>\n\n` +
        `💳 Номер картки: <code>${card || "не налаштовано"}</code>\n` +
        `👤 Отримувач: <b>${recipient || "не налаштовано"}</b>\n\n` +
        `📸 Після оплати надішліть <b>скріншот/фото чека</b> у цей чат.`,
      { parse_mode: "HTML", reply_markup: cancelKeyboard() }
    );
    return;
  }

  // Support reply button
  if (data.startsWith("support_reply:")) {
    if (!isAdmin(chatId)) return;
    const targetChatId = parseInt(data.split(":")[1], 10);
    setState(chatId, "admin_reply_support", { targetChatId });
    await bot.sendMessage(chatId, "✉️ Введіть відповідь користувачу (обов'язково):", {
      reply_markup: cancelKeyboard(),
    });
    return;
  }

  // Admin confirm/reject
  if (data.startsWith("admin_confirm:") || data.startsWith("admin_reject:")) {
    if (!isAdmin(chatId)) {
      await bot.sendMessage(chatId, "⛔ Немає доступу.");
      return;
    }
    const orderId = parseInt(data.split(":")[1], 10);
    const isConfirm = data.startsWith("admin_confirm:");
    const newStatus = isConfirm ? "confirmed" : "rejected";

    const [order] = await db
      .update(botOrdersTable)
      .set({ status: newStatus })
      .where(eq(botOrdersTable.id, orderId))
      .returning();

    if (!order) {
      await bot.sendMessage(chatId, "❌ Замовлення не знайдено.");
      return;
    }

    // Update admin message
    try {
      await bot.editMessageCaption(
        isConfirm ? `✅ Замовлення #${orderId} підтверджено` : `❌ Замовлення #${orderId} відхилено`,
        { chat_id: chatId, message_id: query.message?.message_id }
      );
    } catch {}

    // Notify user
    const [user] = await db.select().from(botUsersTable).where(eq(botUsersTable.id, order.userId));
    if (user) {
      const userMsg = isConfirm
        ? `✅ Ваше замовлення #${orderId} підтверджено!\n⭐ ${order.stars} зірок буде нараховано найближчим часом.`
        : `❌ Ваше замовлення #${orderId} відхилено.\n\nЯкщо є питання — зверніться до підтримки.`;
      try {
        await bot.sendMessage(user.telegramId, userMsg, { reply_markup: mainMenuKeyboard() });
      } catch {}
    }

    await bot.sendMessage(
      chatId,
      isConfirm ? `✅ Замовлення #${orderId} підтверджено` : `❌ Замовлення #${orderId} відхилено`,
      { reply_markup: adminMenuKeyboard() }
    );
    return;
  }
});

bot.on("polling_error", (err) => {
  logger.error({ err }, "Telegram polling error");
});

logger.info("Telegram bot started with polling");
