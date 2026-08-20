import TelegramBot from "node-telegram-bot-api";

let customMenuButtonLabels: string[] = [];

export function setCustomMenuButtonLabels(labels: string[]) {
  customMenuButtonLabels = labels.slice(0, 12);
}

export const mainMenuKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "⭐ Купити Stars" }, { text: "💬 Відгуки" }, { text: "📊 Калькулятор" }],
    [{ text: "💎 Telegram Premium" }, { text: "🛎 Служба підтримки" }, { text: "👤 Мій профіль" }],
    [{ text: "🦊 Продати Stars" }],
    ...customMenuButtonLabels.map((label) => [{ text: label }]),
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

export const paymentKeyboard = (
  stars: number,
  forWhom: string,
  username: string = "",
  methods: Array<{ key: string; label: string }> = [
    { key: "privat", label: "🍎 ПриватБанк" },
    { key: "mono",   label: "🐱 МоноБанк"   },
  ]
): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: methods.map((m) => [
    {
      text: m.label,
      callback_data: `pay:${m.key}:${stars}:${forWhom}:${username}`,
    },
  ]),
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
    [{ text: "🍎 Змінити карту ПриватБанку" }, { text: "🐱 Змінити карту MonoBank" }],
    [{ text: "🏦 Змінити карту АБанку" }, { text: "📢 Канал відгуків" }],
    [{ text: "💎 Ціни Premium" }, { text: "🔄 Перезапустити бота" }],
    [{ text: "🏠 Головне меню" }],
  ],
  resize_keyboard: true,
});

export const cancelKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [[{ text: "❌ Скасувати" }]],
  resize_keyboard: true,
});

export const calculatorExitKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [[{ text: "🚪 Вийти" }]],
  resize_keyboard: true,
});

export const calculatorModeKeyboard = (): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "⭐ Stars → грн", callback_data: "calc_mode:stars_to_uah" }],
    [{ text: "💰 грн → Stars", callback_data: "calc_mode:uah_to_stars" }],
  ],
});

export const bonusProfileKeyboard = (balance: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    ...(balance >= 50
      ? [[{ text: "🎁 Вивести бонуси", callback_data: "bonus_withdraw:start" }]]
      : []),
    ...(balance > 0
      ? [[{ text: "➕ Додати бонуси до замовлення", callback_data: "bonus_order:start" }]]
      : []),
  ],
});

export const bonusOrderKeyboard = (
  baseStars: number,
  forWhom: string,
  username: string,
  balance: number,
): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: "➡️ Без бонусів", callback_data: `bonus_order:skip:${baseStars}:${forWhom}:${username}` }],
    [{ text: `🎁 Додати всі бонуси (+${balance} ⭐️)`, callback_data: `bonus_order:use:${baseStars}:${forWhom}:${username}` }],
  ],
});

export const bonusWithdrawalAdminKeyboard = (withdrawalId: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "✅ Виплатити", callback_data: `bonus_withdraw:approve:${withdrawalId}` },
      { text: "❌ Відхилити", callback_data: `bonus_withdraw:reject:${withdrawalId}` },
    ],
  ],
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

export const starsRatingKeyboard = (): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "⭐ 1", callback_data: "review_rate:1" },
      { text: "⭐⭐ 2", callback_data: "review_rate:2" },
      { text: "⭐⭐⭐ 3", callback_data: "review_rate:3" },
    ],
    [
      { text: "⭐⭐⭐⭐ 4", callback_data: "review_rate:4" },
      { text: "⭐⭐⭐⭐⭐ 5", callback_data: "review_rate:5" },
    ],
  ],
});

export const premiumKeyboard = (
  p1: string, p3: string, p6: string, p12: string
): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: `💎 1 місяць — ${p1} грн`, callback_data: "premium:1" }],
    [{ text: `💎 3 місяці — ${p3} грн`, callback_data: "premium:3" }],
    [{ text: `💎 6 місяців — ${p6} грн`, callback_data: "premium:6" }],
    [{ text: `💎 12 місяців — ${p12} грн`, callback_data: "premium:12" }],
  ],
});
