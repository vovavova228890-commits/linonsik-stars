import { useState } from "react";
import { getGetPublicCatalogQueryKey, useGetPublicCatalog } from "@workspace/api-client-react";
import { ArrowRight, Award, Crown, Gem, Gift, Medal, Rocket, ShieldCheck, Sparkles, Star, Trophy, Wallet, Zap } from "lucide-react";
import { currentBotLabel, isPrimaryBotContext } from "@/lib/bot-context";

type TelegramBridge = {
  sendData?: (data: string) => void;
  close?: () => void;
  ready?: () => void;
};

function telegram(): TelegramBridge | null {
  return (window as Window & { Telegram?: { WebApp?: TelegramBridge } }).Telegram?.WebApp ?? null;
}

function sendToBot(action: string, value?: number) {
  const app = telegram();
  if (app?.sendData) {
    app.sendData(JSON.stringify({ action, value }));
    return true;
  }
  return false;
}

export default function UserShop() {
  const { data, isLoading, isError } = useGetPublicCatalog({
    query: { queryKey: getGetPublicCatalogQueryKey(), refetchInterval: 30_000 },
  });
  const [notice, setNotice] = useState("");

  const action = (name: string, value?: number) => {
    if (sendToBot(name, value)) return;
    setNotice(`Откройте эту страницу через кнопку ${isPrimaryBotContext() ? "первого" : "второго"} Telegram-бота — тогда оформление продолжится прямо в чате.`);
  };

  const rewards = [
    { icon: <Star />, title: "Покупатель", text: "Первая подтверждённая покупка", tone: "gold" },
    { icon: <Medal />, title: "Серебро", text: "2 покупки или от 500 грн", tone: "silver" },
    { icon: <Trophy />, title: "Золото", text: "5 покупок или от 2 000 грн", tone: "amber" },
    { icon: <Crown />, title: "VIP", text: "20 покупок или от 10 000 грн", tone: "violet" },
  ];

  return (
    <main className="shop-page">
      <div className="shop-stars" aria-hidden="true">✦　·　✧　　·　✦　·　　✧</div>
      <header className="shop-header">
        <div className="shop-brand-mark"><Sparkles /></div>
        <div>
          <p className="shop-kicker">STAR MARKET · {currentBotLabel().toUpperCase()}</p>
          <h1>Звезды</h1>
        </div>
        <div className="shop-online"><span /> Онлайн</div>
      </header>

      <section className="shop-hero">
        <div className="hero-glow" />
        <div className="hero-copy">
          <span className="hero-eyebrow"><Zap /> Быстро. Красиво. Надёжно.</span>
          <h2>Твои Stars.<br /><em>Твой уровень.</em></h2>
          <p>Покупай Stars и Premium, поднимайся в рейтинге и получай больше бонусов за активность.</p>
          <div className="hero-actions">
            <button className="shop-button shop-button-primary" onClick={() => action("buy_stars")}>
              <Star /> Купить Stars <ArrowRight />
            </button>
            <button className="shop-button shop-button-dark" onClick={() => action("buy_premium")}>
              <Gem /> Telegram Premium
            </button>
          </div>
        </div>
        <div className="hero-orbit" aria-hidden="true">
          <div className="orbit-ring orbit-ring-one" />
          <div className="orbit-ring orbit-ring-two" />
          <div className="hero-star">★</div>
        </div>
      </section>

      {notice && <button className="shop-notice" onClick={() => setNotice("")}>{notice} <span>×</span></button>}
      {isError && <div className="shop-notice">Не удалось обновить каталог. Откройте Mini App ещё раз.</div>}

      <section className="shop-stats">
        <div><strong>{data?.totalCustomers ?? "—"}</strong><span>участников</span></div>
        <div><strong>{data?.totalConfirmedOrders ?? "—"}</strong><span>покупок подтверждено</span></div>
        <div><strong>{data?.totalStars?.toLocaleString("ru-RU") ?? "—"}</strong><span>Stars куплено</span></div>
      </section>

      <section className="shop-section">
        <div className="section-heading"><div><span className="section-eyebrow"><Wallet /> Актуальные условия</span><h3>Цены без сюрпризов</h3></div><ShieldCheck className="section-mark" /></div>
        <div className="price-grid">
          <button className="price-card price-card-stars" onClick={() => action("buy_stars")}>
            <span className="price-card-icon"><Star /></span><small>Покупка</small><strong>⭐ Stars</strong>
            <b>{isLoading ? "..." : `${data?.starsRate ?? "—"} грн / Star`}</b><span>Выбрать количество <ArrowRight /></span>
          </button>
          <button className="price-card price-card-sell" onClick={() => action("sell_stars")}>
            <span className="price-card-icon"><Wallet /></span><small>Продажа</small><strong>🦊 Sell Stars</strong>
            <b>{isLoading ? "..." : `${data?.sellRate ?? "—"} грн / Star`}</b><span>Оформить в боте <ArrowRight /></span>
          </button>
          <button className="price-card price-card-premium" onClick={() => action("buy_premium")}>
            <span className="price-card-icon"><Gem /></span><small>Подписка</small><strong>💎 Premium</strong>
            <b>{data?.premium?.[0]?.price ?? "—"} грн / 1 месяц</b><span>Посмотреть тарифы <ArrowRight /></span>
          </button>
        </div>
      </section>

      <section className="shop-section">
        <div className="section-heading"><div><span className="section-eyebrow"><Trophy /> Битва за лидерство</span><h3>Топ покупателей</h3></div><span className="live-pill">LIVE</span></div>
        <div className="leaderboard">
          {(data?.leaderboard ?? []).length ? data?.leaderboard.slice(0, 5).map((user, index) => (
            <div className={`public-leader public-leader-${index + 1}`} key={user.id}>
              <span className="public-place">{index === 0 ? <Crown /> : index + 1}</span>
              <span className="public-avatar">{user.name.charAt(0).toUpperCase()}</span>
              <span className="public-name"><b>{user.name}</b><small>{user.purchases} покупок · {user.stars.toLocaleString("ru-RU")} Stars</small></span>
              <strong>{user.spent.toLocaleString("ru-RU")} ₴</strong>
            </div>
          )) : <div className="shop-empty"><Rocket /> Станьте первым в лидерборде</div>}
        </div>
      </section>

      <section className="shop-section">
        <div className="section-heading"><div><span className="section-eyebrow"><Gift /> Награды</span><h3>Собирай свой ранг</h3></div><Award className="section-mark" /></div>
        <div className="reward-grid">
          {rewards.map((reward) => <div className={`reward-card reward-${reward.tone}`} key={reward.title}><span>{reward.icon}</span><b>{reward.title}</b><small>{reward.text}</small></div>)}
        </div>
      </section>

      <footer className="shop-footer">Безопасная оплата · Проверка чека · Поддержка 24/7</footer>
    </main>
  );
}