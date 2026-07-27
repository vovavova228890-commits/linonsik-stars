import React, { useState } from "react";
import { 
  useListUsers, 
  useUpdateUser, 
  getListUsersQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";
import { Search, Ban, Unlock, Wallet, Loader2 } from "lucide-react";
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
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Користувачі</h1>
          <p className="text-muted-foreground mt-1">Управління користувачами бота.</p>
        </div>
        <div className="w-full md:w-72 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Пошук за ID, іменем..." 
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Telegram ID</TableHead>
                <TableHead>Ім'я</TableHead>
                <TableHead>Username</TableHead>
                <TableHead>Баланс</TableHead>
                <TableHead>Дата реєстрації</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead className="text-right">Дії</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : usersData?.users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    Користувачів не знайдено
                  </TableCell>
                </TableRow>
              ) : (
                usersData?.users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-mono">{user.telegramId}</TableCell>
                    <TableCell className="font-medium">{user.firstName} {user.lastName}</TableCell>
                    <TableCell className="text-muted-foreground">{user.username ? `@${user.username}` : "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono font-medium">
                        {user.balance} ⭐
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">{formatDate(user.createdAt)}</TableCell>
                    <TableCell>
                      {user.isBlocked ? (
                        <Badge variant="destructive">Заблоковано</Badge>
                      ) : (
                        <Badge variant="success">Активний</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => openBalanceDialog(user.id)}
                          title="Змінити баланс"
                        >
                          <Wallet className="h-4 w-4" />
                        </Button>
                        <Button 
                          variant={user.isBlocked ? "outline" : "destructive"} 
                          size="sm"
                          onClick={() => handleToggleBlock(user.id, user.isBlocked)}
                          title={user.isBlocked ? "Розблокувати" : "Заблокувати"}
                        >
                          {user.isBlocked ? <Unlock className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={balanceDialogOpen} onOpenChange={setBalanceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Зміна балансу</DialogTitle>
            <DialogDescription>Введіть суму на яку змінити баланс (може бути від'ємною).</DialogDescription>
          </DialogHeader>
          
          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <Label>Сума (⭐)</Label>
              <Input 
                type="number" 
                placeholder="Наприклад: 50 або -10" 
                value={balanceDelta}
                onChange={(e) => setBalanceDelta(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBalanceDialogOpen(false)}>
              Скасувати
            </Button>
            <Button onClick={handleAddBalance} disabled={!balanceDelta || updateUser.isPending}>
              {updateUser.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Зберегти
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
