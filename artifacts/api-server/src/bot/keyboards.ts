import TelegramBot from "node-telegram-bot-api";
import { createAdminAccessToken } from "../lib/adminAccess";

let customMenuButtonLabels: string[] = [];

function adminMiniAppUrl(adminId: number): string | null {
  const isProduction = process.env.NODE_ENV === "production";
  const botInstance = process.env.BOT_INSTANCE === "second" ? "second" : "primary";
  const configuredMiniAppUrl = (
    isProduction
      ? process.env.ADMIN_MINI_APP_URL
      : process.env.ADMIN_DEV_MINI_APP_URL
  )?.trim();
  const devDomain = process.env.REPLIT_DEV_DOMAIN?.trim();
  const devUrl = devDomain
    ? `${devDomain.startsWith("http") ? devDomain : `https://${devDomain}`}/admin/`
    : null;
  // During development, use the current public .replit.dev URL so admins can
  // open the panel without waiting for a production publish. In production,
  // keep using the stable .replit.app URL.
  const baseUrl = configuredMiniAppUrl
    || (isProduction ? "https://payment-bot-vovavova228890.replit.app/admin/" : devUrl);
  if (!baseUrl) return null;
  const miniAppUrl = new URL(baseUrl);
  miniAppUrl.searchParams.set("bot", botInstance);
  if (isProduction) {
    miniAppUrl.searchParams.set("access", createAdminAccessToken(adminId));
  }
  return miniAppUrl.toString();
}

export function setCustomMenuButtonLabels(labels: string[]) {
  customMenuButtonLabels = labels.slice(0, 12);
}

export const mainMenuKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "⭐ Купити Stars" }, { text: "💎 Telegram Premium" }],
    [{ text: "💬 Відгуки" }, { text: "📊 Калькулятор" }],
    [{ text: "👤 Мій профіль" }, { text: "🛎 Служба підтримки" }],
    [{ text: "📦 Мої замовлення" }],
    [{ text: "🦊 Продати Stars" }],
    [{ text: "🏆 Лідерборд покупців" }],
    ...customMenuButtonLabels.map((label) => [{ text: label }]),
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: "Оберіть послугу нижче ✨",
});

export const forWhomKeyboard = (): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
       { text: "🎁 Другу людину", callback_data: "buy_for:friend" },
       { text: "👤 Для себе", callback_data: "buy_for:self" },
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
      text: `⭐ ${s} Stars  •  ${Math.ceil(s * ratePerStar)} грн`,
      callback_data: `stars:${s}:${forWhom}:${username ?? ""}`,
    },
  ]);
  buttons.push([
    {
      text: "✨ Власна кількість (від 50)",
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
    { key: "privat", label: "🍎 ПриватБанк  ›" },
    { key: "mono",   label: "🐱 МоноБанк  ›"   },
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
      { text: "✅ Підтвердити замовлення", callback_data: `admin_confirm:${orderId}` },
      { text: "❌ Відхилити замовлення", callback_data: `admin_reject:${orderId}` },
    ],
  ],
});

export const adminMenuKeyboard = (adminId?: number): TelegramBot.ReplyKeyboardMarkup => ({
  ...(() => {
    const miniAppUrl = adminId ? adminMiniAppUrl(adminId) : null;
    const miniAppRow = miniAppUrl
      ? [[{
          text: "⭐ Відкрити «Зірки»",
          web_app: { url: miniAppUrl },
        }]]
      : [];
    return {
  keyboard: [
    [{ text: "📊 Статистика" }, { text: "⭐ Змінити курс зірок" }],
    [{ text: "🦊 Змінити курс скупки" }, { text: "📨 Зробити розсилку" }],
    [{ text: "🚫 Заблокувати користувача" }, { text: "✅ Розблокувати користувача" }],
    [{ text: "💰 Додати баланс" }, { text: "📋 Експорт користувачів" }],
    [{ text: "🍎 Змінити карту ПриватБанку" }, { text: "🐱 Змінити карту MonoBank" }],
    [{ text: "🏦 Змінити карту АБанку" }, { text: "📢 Канал відгуків" }],
    [{ text: "💎 Ціни Premium" }, { text: "🔄 Перезапустити бота" }],
    [{ text: "🏠 Головне меню" }],
    ...miniAppRow,
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: "Оберіть дію адміністратора 🛡",
    };
  })(),
});

export const adminMiniAppKeyboard = (adminId: number): TelegramBot.InlineKeyboardMarkup | null => {
  const url = adminMiniAppUrl(adminId);
  return url
    ? { inline_keyboard: [[{ text: "⭐ Відкрити «Зірки»", web_app: { url } }]] }
    : null;
};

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
    [{ text: "⭐ Stars  →  гривні", callback_data: "calc_mode:stars_to_uah" }],
    [{ text: "💰 Гривні  →  Stars", callback_data: "calc_mode:uah_to_stars" }],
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
    [{ text: "➡️ Продовжити без бонусів", callback_data: `bonus_order:skip:${baseStars}:${forWhom}:${username}` }],
    [{ text: `🎁 Використати бонуси  +${balance} ⭐️`, callback_data: `bonus_order:use:${baseStars}:${forWhom}:${username}` }],
  ],
});

export const bonusWithdrawalAdminKeyboard = (withdrawalId: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "✅ Підтвердити виплату", callback_data: `bonus_withdraw:approve:${withdrawalId}` },
      { text: "❌ Відхилити виплату", callback_data: `bonus_withdraw:reject:${withdrawalId}` },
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
    [{ text: "💬 Відкрити всі відгуки  ›", url: link }],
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

export const reviewModerationKeyboard = (reviewId: number): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [
      { text: "✅ Опублікувати", callback_data: `review_approve:${reviewId}` },
      { text: "❌ Відхилити", callback_data: `review_reject:${reviewId}` },
    ],
  ],
});

export const reviewPhotoKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "⏭ Пропустити фото" }],
    [{ text: "❌ Скасувати" }],
  ],
  resize_keyboard: true,
  one_time_keyboard: true,
  input_field_placeholder: "Надішліть фото або пропустіть",
});

export const reviewTextKeyboard = (): TelegramBot.ReplyKeyboardMarkup => ({
  keyboard: [
    [{ text: "⏭ Пропустити текст" }],
    [{ text: "❌ Скасувати" }],
  ],
  resize_keyboard: true,
  one_time_keyboard: true,
  input_field_placeholder: "Напишіть відгук або пропустіть",
});

export const premiumKeyboard = (
  p1: string, p3: string, p6: string, p12: string
): TelegramBot.InlineKeyboardMarkup => ({
  inline_keyboard: [
    [{ text: `💎 1 місяць  •  ${p1} грн`, callback_data: "premium:1" }],
    [{ text: `💎 3 місяці  •  ${p3} грн`, callback_data: "premium:3" }],
    [{ text: `💎 6 місяців  •  ${p6} грн`, callback_data: "premium:6" }],
    [{ text: `💎 12 місяців  •  ${p12} грн`, callback_data: "premium:12" }],
  ],
});
