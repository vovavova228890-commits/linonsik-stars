import TelegramBot from "node-telegram-bot-api";

export const mainMenuKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "⭐ Купити Stars" }, { text: "💬 Відгуки" }, { text: "📊 Калькулятор" }],
    [{ text: "💎 Telegram Premium" }, { text: "🛎 Служба підтримки" }, { text: "👤 Мій профіль" }],
    [{ text: "🦊 Продати Stars" }],
  ],
  resize_keyboard: true,
});

export const forWhomKeyboard = (): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "🎁 Другу", callback_data: "buy_for:friend" },
      { text: "👤 Собі", callback_data: "buy_for:self" },
    ],
  ],
});

export const starsAmountsKeyboard = (
  ratePerStar: number,
  forWhom: string,
  username?: string
): TelegramBot.InlineKeyboardMarkup => {
  const amounts = [50, 100, 200, 500];
  const buttons = amounts.map((s) => [
    {
      text: `⭐ ${s} зірок - ${Math.ceil(s * ratePerStar)} грн`,
      callback_data: `stars:${s}:${forWhom}:${username ?? ""}`,
    },
  ]);
  buttons.push([
    {
      text: "✨ Своя кількість (50+)",
      callback_data: `stars:custom:${forWhom}:${username ?? ""}`,
    },
  ]);
  return { inline_keyboard: buttons };
};

export const paymentKeyboard = (stars: number, forWhom: string, username?: string): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      {
        text: "🍎 ПриватБанк",
        callback_data: `pay:privat:${stars}:${forWhom}:${username ?? ""}`,
      },
    ],
    [
      {
        text: "🐱 МоноБанк",
        callback_data: `pay:mono:${stars}:${forWhom}:${username ?? ""}`,
      },
    ],
  ],
});

export const orderActionsKeyboard = (orderId: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "✅ Підтвердити", callback_data: `admin_confirm:${orderId}` },
      { text: "❌ Відхилити", callback_data: `admin_reject:${orderId}` },
    ],
  ],
});

export const adminMenuKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "📊 Статистика" }, { text: "⭐ Змінити курс зірок" }],
    [{ text: "🦊 Змінити курс скупки" }, { text: "📨 Зробити розсилку" }],
    [{ text: "🚫 Заблокувати користувача" }, { text: "✅ Розблокувати користувача" }],
    [{ text: "💰 Додати баланс" }, { text: "📋 Експорт користувачів" }],
    [{ text: "🐱 Змінити карту MonoBank" }, { text: "🍎 Змінити карту ПриватБанку" }],
    [{ text: "🔢 Змінити номер відгуку" }, { text: "🔄 Перезапустити бота" }],
    [{ text: "🏠 Головне меню" }],
  ],
  resize_keyboard: true,
});

export const cancelKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [[{ text: "❌ Скасувати" }]],
  resize_keyboard: true,
});

export const supportReplyKeyboard = (fromChatId: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "✉️ Відповісти", callback_data: `support_reply:${fromChatId}` }],
  ],
});

export const reviewsKeyboard = (link: string): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "💬 Перейти до відгуків", url: link }],
  ],
});
