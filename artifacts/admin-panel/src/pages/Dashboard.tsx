import React from "react";
import { useGetAdminStats, useListOrders, useListUsers } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, ShoppingBag, Clock, TrendingUp, AlertCircle, ChevronRight, DollarSign, Trophy, Activity, Zap, Star, Crown } from "lucide-react";
import { formatMoney, formatDate } from "@/lib/utils";
import { Link } from "wouter";
import { currentBotLabel } from "@/lib/bot-context";

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetAdminStats();
  const { data: ordersData, isLoading: ordersLoading } = useListOrders({ limit: 5 });
  const { data: usersData, isLoading: usersLoading } = useListUsers({ limit: 5000 });
  const topBuyers = [...(usersData?.users ?? [])]
    .filter((user) => user.confirmedOrders > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 3);
  const activeUsers = (usersData?.users ?? []).filter((user) => {
    const lastSeen = new Date(user.lastActivityAt ?? user.createdAt).getTime();
    return !user.isBlocked && Date.now() - lastSeen <= 30 * 86_400_000;
  }).length;
  const conversionRate = stats?.totalOrders
    ? Math.round((stats.confirmedOrders / stats.totalOrders) * 100)
    : 0;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge className="bg-warning/10 text-warning hover:bg-warning/20 border-warning/20 font-medium">Ожидает</Badge>;
      case "confirmed":
        return <Badge className="bg-success/10 text-success hover:bg-success/20 border-success/20 font-medium">Подтвержден</Badge>;
      case "rejected":
        return <Badge className="bg-destructive/10 text-destructive hover:bg-destructive/20 border-destructive/20 font-medium">Отклонен</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getPaymentMethod = (pm: string) => {
    if (pm === "privat") return "ПриватБанк";
    if (pm === "mono") return "МоноБанк";
    if (pm === "abank") return "АБанк";
    return pm;
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Обзор
        </h1>
        <p className="text-muted-foreground text-sm sm:text-base max-w-2xl font-medium tracking-wide">
          Оперативная аналитика и транзакции в реальном времени.
        </p>
      </div>

      {statsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array(4).fill(0).map((_, i) => (
            <div key={i} className="glass-panel p-6 rounded-2xl"><Skeleton className="h-16 w-full rounded-lg bg-white/5" /></div>
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-panel p-6 rounded-2xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <DollarSign className="h-24 w-24" />
            </div>
            <div className="flex items-center gap-3 text-muted-foreground mb-4 relative z-10">
              <div className="p-2 bg-primary/10 rounded-lg text-primary border border-primary/20">
                <TrendingUp className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-xs uppercase tracking-widest">Доход</h3>
            </div>
            <div className="text-3xl font-bold tracking-tight text-white mb-2 relative z-10">{formatMoney(stats.totalRevenue)}</div>
            <div className="text-xs font-mono text-success flex items-center gap-1.5 relative z-10">
              <TrendingUp className="h-3 w-3" />
              <span>+{formatMoney(stats.todayRevenue)} сегодня</span>
            </div>
          </div>

          <div className="glass-panel p-6 rounded-2xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <ShoppingBag className="h-24 w-24" />
            </div>
            <div className="flex items-center gap-3 text-muted-foreground mb-4 relative z-10">
              <div className="p-2 bg-blue-500/10 rounded-lg text-blue-400 border border-blue-500/20">
                <ShoppingBag className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-xs uppercase tracking-widest">Заказы</h3>
            </div>
            <div className="text-3xl font-bold tracking-tight text-white mb-2 relative z-10">{stats.totalOrders}</div>
            <div className="text-xs font-mono text-muted-foreground relative z-10">
              <span className="text-blue-400 font-bold">+{stats.todayOrders}</span> сегодня
            </div>
          </div>

          <div className="glass-panel p-6 rounded-2xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <Users className="h-24 w-24" />
            </div>
            <div className="flex items-center gap-3 text-muted-foreground mb-4 relative z-10">
              <div className="p-2 bg-purple-500/10 rounded-lg text-purple-400 border border-purple-500/20">
                <Users className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-xs uppercase tracking-widest">Клиенты</h3>
            </div>
            <div className="text-3xl font-bold tracking-tight text-white mb-2 relative z-10">{stats.totalUsers}</div>
            {stats.blockedUsers > 0 ? (
              <div className="text-xs font-mono text-destructive flex items-center gap-1.5 relative z-10">
                <AlertCircle className="h-3 w-3" /> 
                <span>{stats.blockedUsers} заблок.</span>
              </div>
            ) : (
              <div className="text-xs font-mono text-muted-foreground relative z-10">Все активны</div>
            )}
          </div>

          <div className="glass-panel p-6 rounded-2xl relative overflow-hidden group border-warning/30 bg-warning/5">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity text-warning">
              <Clock className="h-24 w-24" />
            </div>
            <div className="flex items-center gap-3 text-warning mb-4 relative z-10">
              <div className="p-2 bg-warning/20 rounded-lg border border-warning/30">
                <Clock className="h-4 w-4" />
              </div>
              <h3 className="font-semibold text-xs uppercase tracking-widest">Ожидают</h3>
            </div>
            <div className="text-3xl font-bold tracking-tight text-warning mb-2 relative z-10">{stats.pendingOrders}</div>
            <div className="text-xs font-mono text-warning/80 relative z-10">
              Требуют внимания
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <section className="glass-panel dashboard-feature rounded-2xl p-5 sm:p-6 relative overflow-hidden">
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <div className="flex items-center justify-between gap-4 mb-6 relative">
            <div>
              <div className="flex items-center gap-2 text-primary mb-1.5">
                <Trophy className="h-4 w-4" />
                <span className="text-[10px] font-bold uppercase tracking-[.2em]">Топ покупателей</span>
              </div>
              <h2 className="text-xl font-bold text-white">Звёздная тройка</h2>
            </div>
            <Link href="/users" className="text-xs font-bold text-primary hover:text-white transition-colors">
              Все клиенты
            </Link>
          </div>

          {usersLoading ? (
            <div className="space-y-3"><Skeleton className="h-16 bg-white/5" /><Skeleton className="h-16 bg-white/5" /></div>
          ) : topBuyers.length ? (
            <div className="space-y-2">
              {topBuyers.map((user, index) => (
                <div key={user.id} className="leader-row" data-testid={`row-top-buyer-${user.id}`}>
                  <div className={`leader-place leader-place-${index + 1}`}>
                    {index === 0 ? <Crown className="h-4 w-4" /> : index + 1}
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary/20 to-violet-500/15 border border-white/10 grid place-items-center font-bold text-primary shrink-0">
                    {user.firstName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">{user.firstName} {user.lastName}</p>
                    <p className="text-[10px] text-muted-foreground">{user.confirmedOrders} покупок · {user.purchasedStars.toLocaleString("ru-RU")} Stars</p>
                  </div>
                  <strong className="text-sm text-primary whitespace-nowrap">{formatMoney(user.totalSpent)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-8 text-center">Рейтинг появится после первой подтверждённой покупки.</p>
          )}
        </section>

        <section className="glass-panel dashboard-feature rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-2 text-violet-300 mb-1.5">
            <Activity className="h-4 w-4" />
            <span className="text-[10px] font-bold uppercase tracking-[.2em]">Пульс магазина</span>
          </div>
          <h2 className="text-xl font-bold text-white mb-6">Прямо сейчас</h2>
          <div className="space-y-5">
            <div>
              <div className="flex justify-between text-xs mb-2">
                <span className="text-muted-foreground">Успешные заказы</span>
                <strong className="text-emerald-300">{conversionRate}%</strong>
              </div>
              <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-300 transition-all duration-700" style={{ width: `${conversionRate}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="pulse-stat">
                <span className="pulse-icon bg-violet-500/10 text-violet-300"><Zap className="h-4 w-4" /></span>
                <strong>{activeUsers}</strong>
                <small>активных за 30 дней</small>
              </div>
              <div className="pulse-stat">
                <span className="pulse-icon bg-primary/10 text-primary"><Star className="h-4 w-4" /></span>
                <strong>{usersData?.users.reduce((sum, user) => sum + user.purchasedStars, 0).toLocaleString("ru-RU") ?? 0}</strong>
                <small>Stars куплено всего</small>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-emerald-400/10 bg-emerald-400/[0.04] p-3">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <p className="text-xs text-white/80">{currentBotLabel()} онлайн, данные обновляются автоматически</p>
            </div>
          </div>
        </section>
      </div>

      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-white">Последние транзакции</h2>
          <Link href="/orders" className="text-xs font-bold uppercase tracking-widest text-primary flex items-center gap-1 hover:gap-2 transition-all">
            Все заказы <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="glass-panel rounded-2xl overflow-hidden">
          {ordersLoading ? (
            <div className="p-6 space-y-4">
              <Skeleton className="h-16 w-full rounded-xl bg-white/5" />
              <Skeleton className="h-16 w-full rounded-xl bg-white/5" />
            </div>
          ) : ordersData && ordersData.orders.length > 0 ? (
            <div className="divide-y divide-white/[0.06]">
              {ordersData.orders.map((order) => (
                <div key={order.id} className="p-4 sm:p-6 hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 group">
                  <div className="flex items-start gap-4">
                    <div className="h-10 w-10 rounded-full bg-white/5 border border-white/10 text-muted-foreground flex items-center justify-center shrink-0 font-bold text-sm">
                      {order.firstName ? order.firstName.charAt(0).toUpperCase() : "?"}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{order.firstName}</span>
                        {order.username && <span className="text-muted-foreground text-xs font-medium">@{order.username}</span>}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-3 mt-1.5">
                        <span className="font-mono text-[10px] uppercase tracking-wider">ID: {order.telegramId}</span>
                        <span className="h-1 w-1 rounded-full bg-white/20" />
                        <span className="font-mono">{formatDate(order.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between sm:justify-end gap-6 sm:w-auto w-full pl-14 sm:pl-0">
                    <div className="flex flex-col items-start sm:items-end gap-1">
                      <span className="font-bold text-base tracking-tight text-white">{formatMoney(order.amount)}</span>
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                        {order.stars && <span className="text-primary bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded">{order.stars} Звезд</span>}
                        <span className="text-muted-foreground">{getPaymentMethod(order.paymentMethod)}</span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {getStatusBadge(order.status)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-16 px-4">
              <div className="h-16 w-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4 text-muted-foreground">
                <ShoppingBag className="h-8 w-8 opacity-50" />
              </div>
              <h3 className="text-base font-bold text-white mb-1">Нет транзакций</h3>
              <p className="text-sm text-muted-foreground">Здесь появятся последние заказы от клиентов.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}