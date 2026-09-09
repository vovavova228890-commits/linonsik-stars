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
        toast.success(`Користувача ${!currentStatus ? 'заблоковано' : 'розблоковано'}`);
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Помилка при оновленні статусу");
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
      toast.error("Введіть коректне число");
      return;
    }

    updateUser.mutate({ id: selectedUserId, data: { balanceDelta: delta } }, {
      onSuccess: () => {
        toast.success(`Баланс успішно оновлено`);
        setBalanceDialogOpen(false);
        queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
      },
      onError: () => {
        toast.error("Помилка при оновленні балансу");
      }
    });
  };

  return (
    <div className="space-y-8 pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">Користувачі</h1>
          <p className="text-muted-foreground mt-2 font-medium text-base sm:text-lg">Управління базою клієнтів та балансами.</p>
        </div>
        <div className="w-full md:w-80 relative group">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors">
            <Search className="h-5 w-5" />
          </div>
          <Input 
            placeholder="Пошук за ID, іменем, username..." 
            className="pl-10 h-12 bg-card/60 backdrop-blur-sm border-none shadow-sm focus-visible:ring-2 focus-visible:ring-primary/50 text-base font-medium rounded-xl transition-all"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="bg-card/60 backdrop-blur-sm rounded-2xl border-none shadow-sm overflow-hidden min-h-[400px]">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-medium animate-pulse">Завантаження користувачів...</p>
          </div>
        ) : usersData?.users.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4 px-4 text-center">
            <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center">
              <UsersIcon className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-bold text-foreground">Користувачів не знайдено</h3>
            <p>За вашим запитом немає результатів.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {usersData?.users.map((user) => (
              <div key={user.id} className={`p-4 sm:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${user.isBlocked ? 'bg-destructive/5 hover:bg-destructive/10' : 'hover:bg-muted/50'}`}>
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 font-bold shadow-inner ${user.isBlocked ? 'bg-destructive/20 text-destructive' : 'bg-primary/10 text-primary'}`}>
                    {user.firstName ? user.firstName.charAt(0).toUpperCase() : "?"}
                  </div>
                  <div className="space-y-1 min-w-0 truncate">
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-bold text-foreground text-lg truncate">{user.firstName} {user.lastName}</span>
                      {user.username && <span className="text-muted-foreground font-medium truncate">@{user.username}</span>}
                    </div>
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                      <span className="font-mono text-xs bg-background/50 px-2 py-0.5 rounded border border-border/50 font-semibold">{user.telegramId}</span>
                      <span>•</span>
                      <span>{formatDate(user.createdAt)}</span>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-6 sm:w-auto w-full pl-16 sm:pl-0">
                  <div className="flex flex-col items-start sm:items-end gap-1">
                    <Badge variant="outline" className={`font-mono font-bold text-sm px-2.5 py-1 ${user.balance > 0 ? 'bg-secondary/10 text-secondary-foreground border-secondary/30' : 'bg-muted text-muted-foreground border-border'}`}>
                      {user.balance} Зірок
                    </Badge>
                    {user.isBlocked ? (
                      <span className="text-xs font-bold text-destructive tracking-wider uppercase">Заблоковано</span>
                    ) : (
                      <span className="text-xs font-bold text-success tracking-wider uppercase">Активний</span>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="bg-background shadow-sm hover:border-primary hover:text-primary transition-all duration-300 h-10 w-10"
                      onClick={() => openBalanceDialog(user.id)}
                      title="Змінити баланс"
                    >
                      <Wallet className="h-5 w-5" />
                    </Button>
                    <Button 
                      variant={user.isBlocked ? "outline" : "outline"} 
                      size="icon"
                      className={`shadow-sm transition-all duration-300 h-10 w-10 ${user.isBlocked ? 'bg-success/10 border-success/20 text-success hover:bg-success hover:text-success-foreground' : 'bg-destructive/10 border-destructive/20 text-destructive hover:bg-destructive hover:text-destructive-foreground'}`}
                      onClick={() => handleToggleBlock(user.id, user.isBlocked)}
                      title={user.isBlocked ? "Розблокувати" : "Заблокувати"}
                    >
                      {user.isBlocked ? <Unlock className="h-5 w-5" /> : <Ban className="h-5 w-5" />}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={balanceDialogOpen} onOpenChange={setBalanceDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">Зміна балансу</DialogTitle>
            <DialogDescription className="text-base">Введіть суму на яку змінити баланс (може бути від'ємною).</DialogDescription>
          </DialogHeader>
          
          <div className="py-6 space-y-6">
            <div className="space-y-3">
              <Label className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Сума (Зірок)</Label>
              <div className="relative">
                <Input 
                  type="number" 
                  placeholder="Наприклад: 50 або -10" 
                  value={balanceDelta}
                  onChange={(e) => setBalanceDelta(e.target.value)}
                  className="h-14 text-xl font-mono font-bold pl-4 shadow-inner bg-muted/50 border-border focus-visible:ring-primary"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1 font-bold" onClick={() => setBalanceDelta("10")}>+10</Button>
              <Button type="button" variant="outline" className="flex-1 font-bold" onClick={() => setBalanceDelta("50")}>+50</Button>
              <Button type="button" variant="outline" className="flex-1 font-bold" onClick={() => setBalanceDelta("100")}>+100</Button>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setBalanceDialogOpen(false)} className="font-semibold">
              Скасувати
            </Button>
            <Button onClick={handleAddBalance} disabled={!balanceDelta || updateUser.isPending} className="font-bold shadow-lg shadow-primary/20">
              {updateUser.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wallet className="h-4 w-4 mr-2" />}
              Зберегти
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
