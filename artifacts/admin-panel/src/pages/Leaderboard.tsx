import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getListUsersQueryKey, useListUsers, useUpdateUser } from "@workspace/api-client-react";
import { Eye, EyeOff, Loader2, Medal, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";

export default function Leaderboard() {
  const queryClient = useQueryClient();
  const [showHidden, setShowHidden] = useState(false);
  const { data, isLoading } = useListUsers({ limit: 5000 });
  const updateUser = useUpdateUser();

  const rankedUsers = useMemo(
    () =>
      [...(data?.users ?? [])]
        .filter((user) => user.confirmedOrders > 0)
        .sort((a, b) => {
          if (b.totalSpent !== a.totalSpent) return b.totalSpent - a.totalSpent;
          if (b.confirmedOrders !== a.confirmedOrders) return b.confirmedOrders - a.confirmedOrders;
          return b.purchasedStars - a.purchasedStars;
        }),
    [data?.users],
  );

  const visibleCount = rankedUsers.filter((user) => !user.isLeaderboardHidden).length;
  const hiddenCount = rankedUsers.length - visibleCount;
  const displayedUsers = showHidden
    ? rankedUsers
    : rankedUsers.filter((user) => !user.isLeaderboardHidden);

  const toggleVisibility = (id: number, isHidden: boolean) => {
    updateUser.mutate(
      { id, data: { isLeaderboardHidden: !isHidden } },
      {
        onSuccess: () => {
          toast.success(isHidden ? "Пользователь возвращён в лидерборд" : "Пользователь убран из лидерборда");
          queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
        },
        onError: () => toast.error("Не удалось обновить лидерборд"),
      },
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-primary">
          <Trophy className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-[.22em]">Рейтинг покупателей</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Лидерборд</h1>
        <p className="text-muted-foreground text-sm sm:text-base max-w-2xl">
          Управляйте публичным рейтингом. Скрытие не удаляет пользователя, покупки или бонусный баланс.
        </p>
        {hiddenCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="w-fit border-warning/20 text-warning hover:bg-warning/10"
            onClick={() => setShowHidden((current) => !current)}
          >
            {showHidden ? <EyeOff className="h-4 w-4 mr-2" /> : <Eye className="h-4 w-4 mr-2" />}
            {showHidden ? "Скрыть убранных" : `Показать убранных (${hiddenCount})`}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-widest"><Users className="h-4 w-4" /> Всего участников</div>
          <strong className="block mt-3 text-3xl text-white">{rankedUsers.length}</strong>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center gap-2 text-emerald-300 text-xs uppercase tracking-widest"><Eye className="h-4 w-4" /> Видят в магазине</div>
          <strong className="block mt-3 text-3xl text-white">{visibleCount}</strong>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center gap-2 text-warning text-xs uppercase tracking-widest"><EyeOff className="h-4 w-4" /> Скрыты</div>
          <strong className="block mt-3 text-3xl text-white">{hiddenCount}</strong>
        </div>
      </div>

      <section className="glass-panel rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center h-56 text-muted-foreground">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : displayedUsers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 h-56 text-muted-foreground text-center px-5">
            <Trophy className="h-10 w-10 opacity-40" />
            <p>{hiddenCount > 0 ? "Все участники убраны из лидерборда." : "Подтверждённых покупок пока нет."}</p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {displayedUsers.map((user, index) => (
              <div
                key={user.id}
                className={`flex flex-col sm:flex-row sm:items-center gap-4 p-4 sm:p-5 ${user.isLeaderboardHidden ? "opacity-55 bg-warning/[0.03]" : ""}`}
              >
                <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${index < 3 ? "border-primary/30 bg-primary/10 text-primary" : "border-white/10 bg-white/[0.04] text-muted-foreground"}`}>
                  {index < 3 ? <Medal className="h-5 w-5" /> : <span className="font-bold">{index + 1}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-white truncate">{user.firstName} {user.lastName ?? ""}</strong>
                    {user.isLeaderboardHidden ? (
                      <Badge variant="outline" className="border-warning/30 text-warning">Скрыт</Badge>
                    ) : (
                      <Badge variant="outline" className="border-emerald-400/30 text-emerald-300">В рейтинге</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {user.username ? `@${user.username}` : "Без username"} · {user.confirmedOrders} покупок · {user.purchasedStars.toLocaleString("ru-RU")} Stars
                  </p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-4">
                  <div className="text-left sm:text-right">
                    <strong className="block text-primary">{formatMoney(user.totalSpent)}</strong>
                    <span className="text-[10px] uppercase tracking-widest text-muted-foreground">оборот</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className={user.isLeaderboardHidden
                      ? "border-emerald-400/20 text-emerald-300 hover:bg-emerald-400/10"
                      : "border-warning/20 text-warning hover:bg-warning/10"}
                    onClick={() => toggleVisibility(user.id, user.isLeaderboardHidden)}
                    disabled={updateUser.isPending}
                  >
                    {user.isLeaderboardHidden ? <Eye className="h-4 w-4 mr-2" /> : <EyeOff className="h-4 w-4 mr-2" />}
                    {user.isLeaderboardHidden ? "Вернуть" : "Убрать"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}