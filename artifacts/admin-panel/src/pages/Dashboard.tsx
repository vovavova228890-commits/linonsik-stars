import React from "react";
import { useGetAdminStats, useListOrders } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, ShoppingBag, Clock, TrendingUp, AlertCircle, ChevronRight, Activity, DollarSign } from "lucide-react";
import { formatMoney, formatDate } from "@/lib/utils";
import { Link } from "wouter";

export default function Dashboard() {
  const { data: stats, isLoading: statsLoading } = useGetAdminStats();
  const { data: ordersData, isLoading: ordersLoading } = useListOrders({ limit: 5 });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge className="bg-warning/20 text-warning hover:bg-warning/30 border-none font-semibold">Очікує</Badge>;
      case "confirmed":
        return <Badge className="bg-success/20 text-success hover:bg-success/30 border-none font-semibold">Підтверджено</Badge>;
      case "rejected":
        return <Badge className="bg-destructive/20 text-destructive hover:bg-destructive/30 border-none font-semibold">Відхилено</Badge>;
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
    <div className="space-y-8 pb-10">
      <div className="flex flex-col gap-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary w-fit text-sm font-semibold tracking-wide">
          <Activity className="h-4 w-4" />
          <span>Система активна</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          Огляд
        </h1>
        <p className="text-muted-foreground text-base sm:text-lg max-w-2xl font-medium">
          Аналітика продажів та активність користувачів у реальному часі.
        </p>
      </div>

      {statsLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array(4).fill(0).map((_, i) => (
            <Card key={i} className="border-none shadow-sm"><CardContent className="p-6"><Skeleton className="h-20 w-full rounded-xl" /></CardContent></Card>
          ))}
        </div>
      ) : stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-none shadow-sm hover:shadow-md transition-shadow group relative overflow-hidden bg-card/60 backdrop-blur-sm">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 group-hover:scale-110 transition-all duration-500">
              <DollarSign className="h-16 w-16" />
            </div>
            <CardContent className="p-6 relative z-10">
              <div className="flex items-center gap-3 text-muted-foreground mb-3">
                <div className="p-2 bg-primary/10 rounded-lg text-primary">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider">Дохід</h3>
              </div>
              <div className="text-3xl font-extrabold tracking-tight mb-1">{formatMoney(stats.totalRevenue)}</div>
              <div className="text-sm font-medium text-success flex items-center gap-1">
                <span>+ {formatMoney(stats.todayRevenue)} сьогодні</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm hover:shadow-md transition-shadow group relative overflow-hidden bg-card/60 backdrop-blur-sm">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 group-hover:scale-110 transition-all duration-500">
              <ShoppingBag className="h-16 w-16" />
            </div>
            <CardContent className="p-6 relative z-10">
              <div className="flex items-center gap-3 text-muted-foreground mb-3">
                <div className="p-2 bg-secondary/10 rounded-lg text-secondary-foreground">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider">Замовлення</h3>
              </div>
              <div className="text-3xl font-extrabold tracking-tight mb-1">{stats.totalOrders}</div>
              <div className="text-sm font-medium text-muted-foreground">
                <span className="text-foreground">{stats.todayOrders}</span> нових сьогодні
              </div>
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm hover:shadow-md transition-shadow group relative overflow-hidden bg-card/60 backdrop-blur-sm">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 group-hover:scale-110 transition-all duration-500">
              <Users className="h-16 w-16" />
            </div>
            <CardContent className="p-6 relative z-10">
              <div className="flex items-center gap-3 text-muted-foreground mb-3">
                <div className="p-2 bg-primary/10 rounded-lg text-primary">
                  <Users className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider">Користувачі</h3>
              </div>
              <div className="text-3xl font-extrabold tracking-tight mb-1">{stats.totalUsers}</div>
              {stats.blockedUsers > 0 && (
                <div className="text-sm font-medium text-destructive flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5" /> 
                  <span>{stats.blockedUsers} заблоковано</span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-none shadow-sm hover:shadow-md transition-shadow group relative overflow-hidden bg-warning/5 border border-warning/20">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 group-hover:scale-110 transition-all duration-500 text-warning">
              <Clock className="h-16 w-16" />
            </div>
            <CardContent className="p-6 relative z-10">
              <div className="flex items-center gap-3 text-warning mb-3">
                <div className="p-2 bg-warning/20 rounded-lg">
                  <Clock className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-sm uppercase tracking-wider">Очікують</h3>
              </div>
              <div className="text-3xl font-extrabold tracking-tight text-warning mb-1">{stats.pendingOrders}</div>
              <div className="text-sm font-medium text-warning/80">
                Потребують підтвердження
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold tracking-tight">Останні транзакції</h2>
        <Link href="/orders" className="text-sm font-semibold text-primary flex items-center gap-1 hover:gap-2 transition-all">
          Всі замовлення <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="bg-card/60 backdrop-blur-sm rounded-2xl border-none shadow-sm overflow-hidden">
        {ordersLoading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </div>
        ) : ordersData && ordersData.orders.length > 0 ? (
          <div className="divide-y divide-border/50">
            {ordersData.orders.map((order) => (
              <div key={order.id} className="p-4 sm:p-6 hover:bg-muted/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 group">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-bold">
                    {order.firstName ? order.firstName.charAt(0).toUpperCase() : "?"}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-foreground">{order.firstName}</span>
                      {order.username && <span className="text-muted-foreground text-sm font-medium">@{order.username}</span>}
                    </div>
                    <div className="text-sm text-muted-foreground flex items-center gap-2 mt-1">
                      <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded-md">ID: {order.telegramId}</span>
                      <span>•</span>
                      <span>{formatDate(order.createdAt)}</span>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-6 sm:w-auto w-full pl-16 sm:pl-0">
                  <div className="flex flex-col items-start sm:items-end">
                    <span className="font-extrabold text-lg tracking-tight">{formatMoney(order.amount)}</span>
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      {order.stars && <span className="text-secondary-foreground flex items-center gap-1 px-1.5 py-0.5 rounded bg-secondary/20">{order.stars} Зірок</span>}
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
          <div className="text-center py-12 px-4">
            <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4 text-muted-foreground">
              <ShoppingBag className="h-8 w-8" />
            </div>
            <h3 className="text-lg font-bold mb-1">Немає транзакцій</h3>
            <p className="text-muted-foreground">Тут з'являться останні замовлення від клієнтів.</p>
          </div>
        )}
      </div>
    </div>
  );
}
