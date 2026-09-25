import React, { useState } from "react";
import { 
  useListUsers, 
  useUpdateUser, 
  getListUsersQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";
import { Search, Ban, Unlock, Wallet, Loader2, Users as UsersIcon, Crown, ShoppingBag, Star, Activity, CalendarDays, Eye, EyeOff, Gift } from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";
import { currentBotLabel } from "@/lib/bot-context";

type Rank = {
  label: string;
  icon: string;
  className: string;
};

function getBuyerRank(confirmedOrders: number, totalSpent: number): Rank {
  if (confirmedOrders >= 20 || totalSpent >= 10000) return { label: "VIP", icon: "👑", className: "rank-vip" };
  if (confirmedOrders >= 10 || totalSpent >= 5000) return { label: "Платина", icon: "💎", className: "rank-platinum" };
  if (confirmedOrders >= 5 || totalSpent >= 2000) return { label: "Золото", icon: "🥇", className: "rank-gold" };
  if (confirmedOrders >= 2 || totalSpent >= 500) return { label: "Серебро", icon: "🥈", className: "rank-silver" };
  if (confirmedOrders >= 1) return { label: "Покупатель", icon: "⭐", className: "rank-buyer" };
  return { label: "Новичок", icon: "🌙", className: "rank-new" };
}

function getActivity(lastActivityAt: string | null | undefined, createdAt: string, isBlocked: boolean) {
  if (isBlocked) return { label: "Заблокирован", className: "bg-destructive", pulse: false };
  const last = new Date(lastActivityAt ?? createdAt).getTime();
  const days = (Date.now() - last) / 86_400_000;
  if (days <= 7) return { label: "Очень активен", className: "bg-emerald-400", pulse: true };
  if (days <= 30) return { label: "Активен", className: "bg-green-500", pulse: false };
  if (days <= 90) return { label: "Редко заходит", className: "bg-amber-400", pulse: false };
  return { label: "Неактивен", className: "bg-slate-500", pulse: false };
}

export default function Users() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);
  const queryClient = useQueryClient();
  const [balanceDialogOpen, setBalanceDialogOpen] = useState(false);
  const [awardDialogOpen, setAwardDialogOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [balanceDelta, setBalanceDelta] = useState("");
  const [awardAmount, setAwardAmount] = useState("");

  const { data: usersData, isLoading } = useListUsers({ 
    search: debouncedSearch || undefined,
    limit: 5000
  });

  const updateUser = useUpdateUser();

  const handleToggleBlock = (id: number, currentStatus: boolean) => {
    updateUser.mutate({ id, data: { isBlocked: !currentStatus } }, {
      onSuccess: () => {
        toast.success(`Пользователь ${!currentStatus ? 'заблокирован' : 'разблокирован'}`);
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Ошибка при обновлении статуса");
      }
    });
  };

  const handleToggleLeaderboard = (id: number, currentStatus: boolean) => {
    updateUser.mutate({ id, data: { isLeaderboardHidden: !currentStatus } }, {
      onSuccess: () => {
        toast.success(!currentStatus ? "Пользователь убран из лидерборда" : "Пользователь возвращён в лидерборд");
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Ошибка при обновлении лидерборда");
      }
    });
  };

  const openBalanceDialog = (id: number) => {
    setSelectedUserId(id);
    setBalanceDelta("");
    setBalanceDialogOpen(true);
  };

  const openAwardDialog = (id: number) => {
    setSelectedUserId(id);
    setAwardAmount("");
    setAwardDialogOpen(true);
  };

  const handleAwardBonusStars = () => {
    const amount = Number(awardAmount);
    if (!selectedUserId || !Number.isSafeInteger(amount) || amount <= 0) {
      toast.error("Введите целое количество Stars больше нуля");
      return;
    }

    updateUser.mutate({ id: selectedUserId, data: { balanceDelta: amount } }, {
      onSuccess: () => {
        toast.success(`Начислено ${amount} бонусных Stars`);
        setAwardDialogOpen(false);
        setAwardAmount("");
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Не удалось начислить бонусные Stars");
      }
    });
  };

  const handleAddBalance = () => {
    if (!selectedUserId || !balanceDelta) return;
    
    const delta = parseInt(balanceDelta, 10);
    if (isNaN(delta)) {
      toast.error("Введите корректное число");
      return;
    }

    updateUser.mutate({ id: selectedUserId, data: { balanceDelta: delta } }, {
      onSuccess: () => {
        toast.success(`Баланс успешно обновлен`);
        setBalanceDialogOpen(false);
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Ошибка при обновлении баланса");
      }
    });
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Клиенты</h1>
          <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">
            Пользователи {currentBotLabel()}, их покупки, ранги и активность.
          </p>
        </div>
        <div className="w-full md:w-80 relative group">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors">
            <Search className="h-4 w-4" />
          </div>
          <Input 
            placeholder="Поиск по ID, имени, username..." 
            className="pl-10 h-11 bg-black/40 border-white/10 focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary text-sm rounded-xl transition-all text-white"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden min-h-[400px]">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-mono text-sm uppercase tracking-widest animate-pulse">Поиск клиентов...</p>
          </div>
        ) : usersData?.users.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4 px-4 text-center">
            <div className="h-16 w-16 bg-white/5 rounded-full flex items-center justify-center border border-white/10">
              <UsersIcon className="h-8 w-8 opacity-50" />
            </div>
            <h3 className="text-lg font-bold text-white">Клиенты не найдены</h3>
            <p className="text-sm">По вашему запросу нет результатов.</p>
          </div>
        ) : (
          <div className="grid gap-4 p-3 sm:p-5 lg:grid-cols-2">
            {usersData?.users.map((user) => {
              const rank = getBuyerRank(user.confirmedOrders, user.totalSpent);
              const activity = getActivity(user.lastActivityAt, user.createdAt, user.isBlocked);
              return (
              <article key={user.id} className={`customer-card p-4 sm:p-5 ${user.isBlocked ? 'opacity-70 border-destructive/20' : ''}`}>
                <div className="flex items-start gap-4">
                  <div className="relative shrink-0">
                    <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary/25 to-violet-500/15 border border-primary/20 flex items-center justify-center text-xl font-black text-primary">
                      {user.firstName?.charAt(0).toUpperCase() ?? "?"}
                    </div>
                    <span className={`absolute -right-1 -bottom-1 h-3.5 w-3.5 rounded-full border-[3px] border-[#0d0e16] ${activity.className} ${activity.pulse ? 'animate-pulse' : ''}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-white truncate">{user.firstName} {user.lastName}</h3>
                       <Badge variant="outline" className={`rank-badge ${rank.className}`}>{rank.icon} {rank.label}</Badge>
                       {user.isLeaderboardHidden && <Badge variant="outline" className="border-warning/30 text-warning">Скрыт из рейтинга</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 truncate">{user.username ? `@${user.username}` : "Без username"} · ID {user.telegramId}</p>
                    <div className="flex items-center gap-2 mt-2 text-[11px] font-semibold text-muted-foreground">
                      <Activity className="h-3 w-3" />
                      <span>{activity.label}</span>
                      <span className="text-white/20">•</span>
                      <CalendarDays className="h-3 w-3" />
                      <span>{formatDate(user.lastActivityAt ?? user.createdAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5">
                  <div className="customer-stat"><ShoppingBag /><strong>{user.confirmedOrders}</strong><span>покупок</span></div>
                  <div className="customer-stat"><Wallet /><strong>{user.totalSpent.toLocaleString("ru-RU")} ₴</strong><span>потрачено</span></div>
                  <div className="customer-stat"><Star /><strong>{user.purchasedStars.toLocaleString("ru-RU")}</strong><span>куплено ⭐</span></div>
                  <div className="customer-stat"><Crown /><strong>{user.balance}</strong><span>бонусов</span></div>
                </div>

                <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/[0.06]">
                  <span className="text-[10px] uppercase tracking-widest text-muted-foreground">В боте с {formatDate(user.createdAt)}</span>
                  <div className="flex gap-2 shrink-0">
                    <Button 
                      variant="outline"
                      size="icon"
                      className={`h-9 w-9 transition-all duration-300 ${user.isLeaderboardHidden ? 'bg-success/5 border-success/20 text-success hover:bg-success hover:text-white' : 'bg-warning/5 border-warning/20 text-warning hover:bg-warning hover:text-black'}`}
                      onClick={() => handleToggleLeaderboard(user.id, user.isLeaderboardHidden)}
                      title={user.isLeaderboardHidden ? "Вернуть в лидерборд" : "Убрать из лидерборда"}
                      aria-label={user.isLeaderboardHidden ? "Вернуть в лидерборд" : "Убрать из лидерборда"}
                      disabled={updateUser.isPending}
                    >
                      {user.isLeaderboardHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </Button>
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="bg-black/40 border-white/10 hover:border-primary/50 hover:text-primary transition-all duration-300 h-9 w-9"
                      onClick={() => openBalanceDialog(user.id)}
                      title="Изменить баланс"
                      aria-label="Изменить бонусный баланс"
                      disabled={updateUser.isPending}
                    >
                      <Wallet className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 bg-primary/5 border-primary/20 text-primary hover:bg-primary hover:text-black transition-all duration-300"
                      onClick={() => openAwardDialog(user.id)}
                      title="Выдать бонусные Stars"
                      aria-label={`Выдать бонусные Stars: ${user.firstName}`}
                      disabled={updateUser.isPending}
                    >
                      <Gift className="h-4 w-4" />
                    </Button>
                    <Button 
                      variant="outline" 
                      size="icon"
                      className={`h-9 w-9 transition-all duration-300 ${user.isBlocked ? 'bg-success/5 border-success/20 text-success hover:bg-success hover:text-white' : 'bg-destructive/5 border-destructive/20 text-destructive hover:bg-destructive hover:text-white'}`}
                      onClick={() => handleToggleBlock(user.id, user.isBlocked)}
                      title={user.isBlocked ? "Разблокировать" : "Заблокировать"}
                      aria-label={user.isBlocked ? "Разблокировать" : "Заблокировать"}
                      disabled={updateUser.isPending}
                    >
                      {user.isBlocked ? <Unlock className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </article>
            )})}
          </div>
        )}
      </div>

      <Dialog open={balanceDialogOpen} onOpenChange={setBalanceDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card/80 backdrop-blur-3xl border-white/10">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-white">Бонусный баланс</DialogTitle>
            <DialogDescription className="text-sm">Добавьте или снимите бонусные Stars. Для снятия введите отрицательное число.</DialogDescription>
          </DialogHeader>
          
          <div className="py-6 space-y-6">
            <div className="space-y-3">
              <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Изменение, ⭐</Label>
              <Input 
                type="number" 
                placeholder="Например: 50 или -10" 
                value={balanceDelta}
                onChange={(e) => setBalanceDelta(e.target.value)}
                className="h-12 text-lg font-mono font-bold pl-4 bg-black/40 border-white/10 focus-visible:ring-primary text-white"
                autoFocus
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1 font-mono font-bold border-white/10 hover:bg-white/5" onClick={() => setBalanceDelta("10")}>+10</Button>
              <Button type="button" variant="outline" className="flex-1 font-mono font-bold border-white/10 hover:bg-white/5" onClick={() => setBalanceDelta("50")}>+50</Button>
              <Button type="button" variant="outline" className="flex-1 font-mono font-bold border-white/10 hover:bg-white/5" onClick={() => setBalanceDelta("100")}>+100</Button>
            </div>
          </div>

          <DialogFooter className="gap-3 sm:gap-0">
            <Button variant="ghost" onClick={() => setBalanceDialogOpen(false)} className="text-muted-foreground hover:text-white">
              Отмена
            </Button>
            <Button onClick={handleAddBalance} disabled={!balanceDelta || updateUser.isPending} className="bg-primary text-primary-foreground font-bold hover:bg-primary/90">
              {updateUser.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wallet className="h-4 w-4 mr-2" />}
              Сохранить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={awardDialogOpen} onOpenChange={setAwardDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card/80 backdrop-blur-3xl border-white/10">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-white">Выдать бонусные Stars</DialogTitle>
            <DialogDescription className="text-sm">
              Начисление сразу обновит бонусный баланс клиента и отобразится в его профиле бота.
            </DialogDescription>
          </DialogHeader>
          <div className="py-6 space-y-5">
            <div className="space-y-3">
              <Label htmlFor="bonus-star-amount" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                Количество Stars
              </Label>
              <Input
                id="bonus-star-amount"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                placeholder="Например: 25"
                value={awardAmount}
                onChange={(event) => setAwardAmount(event.target.value)}
                className="h-12 text-lg font-mono font-bold pl-4 bg-black/40 border-white/10 focus-visible:ring-primary text-white"
                autoFocus
              />
            </div>
            <div className="flex gap-2">
              {[10, 50, 100].map((amount) => (
                <Button
                  key={amount}
                  type="button"
                  variant="outline"
                  className="flex-1 font-mono font-bold border-white/10 hover:bg-white/5"
                  onClick={() => setAwardAmount(String(amount))}
                >
                  +{amount}
                </Button>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-3 sm:gap-0">
            <Button variant="ghost" onClick={() => setAwardDialogOpen(false)} className="text-muted-foreground hover:text-white">
              Отмена
            </Button>
            <Button
              onClick={handleAwardBonusStars}
              disabled={!awardAmount || updateUser.isPending}
              className="bg-primary text-primary-foreground font-bold hover:bg-primary/90"
            >
              {updateUser.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Gift className="h-4 w-4 mr-2" />}
              Начислить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}