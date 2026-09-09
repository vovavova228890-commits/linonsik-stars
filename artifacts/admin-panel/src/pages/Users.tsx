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
import { Search, Ban, Unlock, Wallet, Loader2, Users as UsersIcon } from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";

export default function Users() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);
  const queryClient = useQueryClient();
  const [balanceDialogOpen, setBalanceDialogOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [balanceDelta, setBalanceDelta] = useState("");

  const { data: usersData, isLoading } = useListUsers({ 
    search: debouncedSearch || undefined,
    limit: 50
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

  const openBalanceDialog = (id: number) => {
    setSelectedUserId(id);
    setBalanceDelta("");
    setBalanceDialogOpen(true);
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
          <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">Управление базой клиентов и балансами звезд.</p>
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
          <div className="divide-y divide-white/[0.06]">
            {usersData?.users.map((user) => (
              <div key={user.id} className={`p-4 sm:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${user.isBlocked ? 'bg-destructive/5' : 'hover:bg-white/[0.02]'}`}>
                <div className="flex items-center gap-5 flex-1 min-w-0">
                  <div className={`h-12 w-12 rounded-xl border flex items-center justify-center shrink-0 font-bold text-sm ${user.isBlocked ? 'bg-destructive/10 border-destructive/20 text-destructive' : 'bg-white/5 border-white/10 text-muted-foreground'}`}>
                    {user.firstName ? user.firstName.charAt(0).toUpperCase() : "?"}
                  </div>
                  <div className="space-y-1.5 min-w-0 truncate">
                    <div className="flex items-center gap-2 truncate">
                      <span className={`font-bold text-base truncate ${user.isBlocked ? 'text-destructive/80' : 'text-white'}`}>{user.firstName} {user.lastName}</span>
                      {user.username && <span className="text-muted-foreground font-medium text-xs truncate">@{user.username}</span>}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-3">
                      <span className="font-mono bg-black/40 px-2 py-0.5 rounded border border-white/5 font-medium">{user.telegramId}</span>
                      <span className="h-1 w-1 rounded-full bg-white/20" />
                      <span className="font-mono">{formatDate(user.createdAt)}</span>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-6 sm:w-auto w-full pl-16 sm:pl-0">
                  <div className="flex flex-col items-start sm:items-end gap-1.5">
                    <Badge variant="outline" className={`font-mono font-bold text-xs px-2.5 py-1 ${user.balance > 0 ? 'bg-primary/10 text-primary border-primary/20' : 'bg-white/5 text-muted-foreground border-white/10'}`}>
                      {user.balance} Звезд
                    </Badge>
                    {user.isBlocked ? (
                      <span className="text-[10px] font-bold text-destructive tracking-widest uppercase">Заблокирован</span>
                    ) : (
                      <span className="text-[10px] font-bold text-success/80 tracking-widest uppercase">Активен</span>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="bg-black/40 border-white/10 hover:border-primary/50 hover:text-primary transition-all duration-300 h-9 w-9"
                      onClick={() => openBalanceDialog(user.id)}
                      title="Изменить баланс"
                    >
                      <Wallet className="h-4 w-4" />
                    </Button>
                    <Button 
                      variant="outline" 
                      size="icon"
                      className={`h-9 w-9 transition-all duration-300 ${user.isBlocked ? 'bg-success/5 border-success/20 text-success hover:bg-success hover:text-white' : 'bg-destructive/5 border-destructive/20 text-destructive hover:bg-destructive hover:text-white'}`}
                      onClick={() => handleToggleBlock(user.id, user.isBlocked)}
                      title={user.isBlocked ? "Разблокировать" : "Заблокировать"}
                    >
                      {user.isBlocked ? <Unlock className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={balanceDialogOpen} onOpenChange={setBalanceDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card/80 backdrop-blur-3xl border-white/10">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-white">Изменение баланса</DialogTitle>
            <DialogDescription className="text-sm">Введите сумму (Звезд) для изменения баланса. Можно использовать отрицательные значения.</DialogDescription>
          </DialogHeader>
          
          <div className="py-6 space-y-6">
            <div className="space-y-3">
              <Label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Сумма</Label>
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
    </div>
  );
}